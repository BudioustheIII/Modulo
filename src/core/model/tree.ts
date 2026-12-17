/**
 * Hierarchy operations. All mutators operate on a mutable project (an immer
 * draft in practice) and keep parent/children links consistent.
 */
import { uid } from "./factory";
import { isContainerType, type ElementNode, type Project, type StyleProps } from "./types";

export function getParent(p: Project, id: string): ElementNode | null {
  const el = p.elements[id];
  return el?.parentId ? p.elements[el.parentId] ?? null : null;
}

/** Ancestors from the direct parent up to the root. */
export function ancestors(p: Project, id: string): string[] {
  const out: string[] = [];
  let cur = p.elements[id]?.parentId ?? null;
  while (cur) {
    out.push(cur);
    cur = p.elements[cur]?.parentId ?? null;
  }
  return out;
}

/** Path from root to the element, inclusive. */
export function pathTo(p: Project, id: string): string[] {
  return [...ancestors(p, id).reverse(), id];
}

export function isAncestor(p: Project, ancestorId: string, id: string): boolean {
  return ancestors(p, id).includes(ancestorId);
}

export function descendants(p: Project, id: string): string[] {
  const out: string[] = [];
  const walk = (cid: string) => {
    for (const c of p.elements[cid]?.children ?? []) {
      out.push(c);
      walk(c);
    }
  };
  walk(id);
  return out;
}

export function isContainer(p: Project, id: string): boolean {
  const el = p.elements[id];
  return !!el && isContainerType(el.type);
}

export function insertElement(p: Project, el: ElementNode, parentId: string, index?: number) {
  const parent = p.elements[parentId];
  if (!parent) throw new Error(`Unknown parent ${parentId}`);
  el.parentId = parentId;
  p.elements[el.id] = el;
  const i = index === undefined ? parent.children.length : Math.max(0, Math.min(index, parent.children.length));
  parent.children.splice(i, 0, el.id);
}

/** Removes an element and its subtree, plus any graph nodes referencing them. */
export function removeElement(p: Project, id: string) {
  if (id === p.rootId) return;
  const el = p.elements[id];
  if (!el) return;
  const doomed = new Set([id, ...descendants(p, id)]);
  const parent = el.parentId ? p.elements[el.parentId] : null;
  if (parent) parent.children = parent.children.filter((c) => c !== id);
  for (const d of doomed) delete p.elements[d];
  const deadNodes = new Set(p.graph.nodes.filter((n) => n.elementId && doomed.has(n.elementId)).map((n) => n.id));
  if (deadNodes.size) {
    p.graph.nodes = p.graph.nodes.filter((n) => !deadNodes.has(n.id));
    p.graph.edges = p.graph.edges.filter((e) => !deadNodes.has(e.source) && !deadNodes.has(e.target));
  }
}

/** Moves an element under a new parent at an index (index refers to the final position). */
export function moveElement(p: Project, id: string, parentId: string, index?: number): boolean {
  if (id === p.rootId || id === parentId || isAncestor(p, id, parentId)) return false;
  const el = p.elements[id];
  const target = p.elements[parentId];
  if (!el || !target || !isContainerType(target.type)) return false;
  const old = el.parentId ? p.elements[el.parentId] : null;
  if (old) {
    const oldIndex = old.children.indexOf(id);
    old.children.splice(oldIndex, 1);
    if (old.id === parentId && index !== undefined && oldIndex < index) index -= 1;
  }
  const i = index === undefined ? target.children.length : Math.max(0, Math.min(index, target.children.length));
  target.children.splice(i, 0, id);
  el.parentId = parentId;
  return true;
}

export interface Subtree {
  rootIds: string[];
  elements: Record<string, ElementNode>;
}

/** Deep-copies the given elements (and their subtrees) into a detached bundle. */
export function extractSubtree(p: Project, ids: string[]): Subtree {
  const elements: Record<string, ElementNode> = {};
  const roots = ids.filter((id) => !ids.some((o) => o !== id && isAncestor(p, o, id)));
  for (const r of roots) {
    for (const id of [r, ...descendants(p, r)]) elements[id] = structuredClone(p.elements[id]);
  }
  return { rootIds: roots, elements };
}

/** Inserts a bundle with fresh ids. Returns the new root ids. */
export function insertSubtree(p: Project, bundle: Subtree, parentId: string, index?: number, offset = 0): string[] {
  const map = new Map<string, string>();
  for (const id of Object.keys(bundle.elements)) map.set(id, uid("e"));
  const newRoots: string[] = [];
  let i = index;
  for (const rootId of bundle.rootIds) {
    const clone = (oldId: string, newParent: string): ElementNode => {
      const src = bundle.elements[oldId];
      const el: ElementNode = {
        ...structuredClone(src),
        id: map.get(oldId)!,
        parentId: newParent,
        children: src.children.map((c) => map.get(c)!),
      };
      p.elements[el.id] = el;
      for (const c of src.children) clone(c, el.id);
      return el;
    };
    const root = clone(rootId, parentId);
    if (offset && root.style.x !== undefined) root.style.x += offset;
    if (offset && root.style.y !== undefined) root.style.y += offset;
    const parent = p.elements[parentId];
    const at = i === undefined ? parent.children.length : Math.min(i, parent.children.length);
    parent.children.splice(at, 0, root.id);
    if (i !== undefined) i = at + 1;
    newRoots.push(root.id);
  }
  return newRoots;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Wraps sibling elements in a new free-layout container. Positions are
 * preserved using measured rects (relative to the common parent) when given.
 */
export function groupElements(
  p: Project,
  ids: string[],
  container: ElementNode,
  rects: Record<string, Rect> = {},
): string | null {
  if (!ids.length) return null;
  const parentId = p.elements[ids[0]]?.parentId;
  if (!parentId || !ids.every((id) => p.elements[id]?.parentId === parentId)) return null;
  const parent = p.elements[parentId];
  const ordered = parent.children.filter((c) => ids.includes(c));
  const index = parent.children.indexOf(ordered[0]);
  const parentFree = parent.style.display === "free";

  const box = (id: string): Rect => {
    if (rects[id]) return rects[id];
    const s = p.elements[id].style;
    return { x: s.x ?? 0, y: s.y ?? 0, w: parseFloat(s.width ?? "") || 100, h: parseFloat(s.height ?? "") || 40 };
  };
  const boxes = ordered.map(box);
  const minX = Math.min(...boxes.map((b) => b.x));
  const minY = Math.min(...boxes.map((b) => b.y));
  const maxX = Math.max(...boxes.map((b) => b.x + b.w));
  const maxY = Math.max(...boxes.map((b) => b.y + b.h));

  container.style = {
    ...container.style,
    display: "free",
    width: `${Math.round(maxX - minX)}px`,
    height: `${Math.round(maxY - minY)}px`,
    backgroundColor: undefined,
    borderRadius: undefined,
  };
  if (parentFree) {
    container.style.x = Math.round(minX);
    container.style.y = Math.round(minY);
  }
  insertElement(p, container, parentId, index);
  ordered.forEach((id, i) => {
    moveElement(p, id, container.id);
    const s = p.elements[id].style;
    s.x = Math.round(boxes[i].x - minX);
    s.y = Math.round(boxes[i].y - minY);
  });
  return container.id;
}

/** Dissolves a container, lifting its children into the container's parent. */
export function ungroupElement(p: Project, id: string, rects: Record<string, Rect> = {}): string[] {
  const el = p.elements[id];
  if (!el || !el.parentId || !isContainerType(el.type) || el.type === "page") return [];
  const parent = p.elements[el.parentId];
  let index = parent.children.indexOf(id);
  const lifted = [...el.children];
  const parentFree = parent.style.display === "free";
  for (const c of lifted) {
    moveElement(p, c, parent.id, index + 1);
    index += 1;
    if (parentFree) {
      const s: StyleProps = p.elements[c].style;
      if (rects[c]) {
        s.x = Math.round(rects[c].x);
        s.y = Math.round(rects[c].y);
      } else {
        s.x = (s.x ?? 0) + (el.style.x ?? 0);
        s.y = (s.y ?? 0) + (el.style.y ?? 0);
      }
    }
  }
  removeElement(p, id);
  return lifted;
}

/** Unique, human-friendly element names ("Button", "Button 2", ...). */
export function uniqueName(p: Project, base: string): string {
  const names = new Set(Object.values(p.elements).map((e) => e.name));
  if (!names.has(base)) return base;
  let i = 2;
  while (names.has(`${base} ${i}`)) i++;
  return `${base} ${i}`;
}
