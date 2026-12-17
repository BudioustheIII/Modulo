/**
 * Editor commands. UI components call these instead of touching the project
 * directly, which keeps the data model independent from the views.
 */
import { layerFor } from "@/core/codegen/style";
import { nodeDef, referenceTypeFor } from "@/core/graph/registry";
import { validateConnection, type Connection } from "@/core/graph/validate";
import { createElement, uid } from "@/core/model/factory";
import {
  extractSubtree,
  groupElements,
  insertElement,
  insertSubtree,
  isAncestor,
  moveElement,
  removeElement,
  ungroupElement,
  uniqueName,
  type Rect,
} from "@/core/model/tree";
import {
  isContainerType,
  type ElementNode,
  type ElementProps,
  type ElementType,
  type GraphNode,
  type Project,
  type StyleLayer,
  type StyleProps,
} from "@/core/model/types";
import { toast } from "@/ui/toast";
import { get, mutate, set } from "./editor";

// ───────────────────────────────────────── Selection

export function select(ids: string[], additive = false) {
  const s = get();
  if (!additive) {
    set({ selection: ids, editingText: null });
    return;
  }
  const cur = new Set(s.selection);
  for (const id of ids) cur.has(id) ? cur.delete(id) : cur.add(id);
  set({ selection: [...cur], editingText: null });
}

export function setHovered(id: string | null) {
  if (get().hovered !== id) set({ hovered: id });
}

function primaryParent(p: Project): string {
  const sel = get().selection;
  const id = sel[sel.length - 1];
  const el = id ? p.elements[id] : undefined;
  if (!el) return p.rootId;
  if (isContainerType(el.type)) return el.id;
  return el.parentId ?? p.rootId;
}

// ───────────────────────────────────────── Elements

export interface AddOptions {
  parentId?: string;
  index?: number;
  x?: number;
  y?: number;
  props?: ElementProps;
  style?: StyleProps;
}

export function addElement(type: ElementType, opts: AddOptions = {}): string | null {
  const p = get().project;
  if (!p) return null;
  const parentId = opts.parentId ?? primaryParent(p);
  const parent = p.elements[parentId];
  if (!parent || !isContainerType(parent.type)) return null;
  const el = createElement(type);
  el.name = uniqueName(p, el.name);
  if (opts.props) Object.assign(el.props, opts.props);
  if (opts.style) Object.assign(el.style, opts.style);
  if (parent.style.display === "free") {
    const n = parent.children.length;
    el.style.x = Math.round(opts.x ?? 40 + (n % 6) * 24);
    el.style.y = Math.round(opts.y ?? 40 + (n % 6) * 24);
  }
  if (type === "section" && parent.type !== "page") el.style.width = "100%";
  mutate((d) => insertElement(d, el, parentId, opts.index));
  set({ selection: [el.id], leftTab: get().leftTab });
  return el.id;
}

export function deleteElements(ids: string[] = get().selection) {
  const p = get().project;
  if (!p) return;
  const targets = ids.filter((id) => id !== p.rootId && p.elements[id]);
  if (!targets.length) return;
  mutate((d) => targets.forEach((id) => removeElement(d, id)));
  set({ selection: [], editingText: null });
}

export function duplicateElements(ids: string[] = get().selection) {
  const p = get().project;
  if (!p) return;
  const targets = ids.filter((id) => id !== p.rootId && p.elements[id]);
  if (!targets.length) return;
  const bundle = extractSubtree(p, targets);
  let created: string[] = [];
  mutate((d) => {
    for (const rootId of bundle.rootIds) {
      const el = d.elements[rootId];
      const parent = d.elements[el.parentId!];
      const idx = parent.children.indexOf(rootId) + 1;
      const offset = parent.style.display === "free" ? 16 : 0;
      created = created.concat(insertSubtree(d, { rootIds: [rootId], elements: bundle.elements }, parent.id, idx, offset));
    }
    for (const id of created) d.elements[id].name = uniqueName(d as Project, d.elements[id].name);
  });
  set({ selection: created });
}

export function copyElements(ids: string[] = get().selection) {
  const p = get().project;
  if (!p) return;
  const targets = ids.filter((id) => id !== p.rootId && p.elements[id]);
  if (!targets.length) return;
  set({ clipboard: extractSubtree(p, targets) });
}

export function cutElements() {
  copyElements();
  deleteElements();
}

export function pasteElements() {
  const s = get();
  const p = s.project;
  if (!p || !s.clipboard) return;
  const parentId = primaryParent(p);
  const parent = p.elements[parentId];
  let created: string[] = [];
  mutate((d) => {
    created = insertSubtree(d, s.clipboard!, parentId, undefined, parent.style.display === "free" ? 16 : 0);
    for (const id of created) d.elements[id].name = uniqueName(d as Project, d.elements[id].name);
  });
  set({ selection: created });
}

export function moveElements(ids: string[], parentId: string, index?: number, positions?: Record<string, { x: number; y: number }>) {
  const p = get().project;
  if (!p) return;
  const movable = ids.filter((id) => id !== p.rootId && id !== parentId && !isAncestor(p, id, parentId));
  if (!movable.length) return;
  mutate((d) => {
    let i = index;
    for (const id of movable) {
      moveElement(d, id, parentId, i);
      if (i !== undefined) i = d.elements[parentId].children.indexOf(id) + 1;
      const pos = positions?.[id];
      if (pos) {
        d.elements[id].style.x = Math.round(pos.x);
        d.elements[id].style.y = Math.round(pos.y);
      }
    }
  });
}

/**
 * Moves elements into a parent, before a given sibling (or at the end), in
 * one undo step. Positions apply when the new parent is a free layout.
 */
export function placeElements(
  ids: string[],
  parentId: string,
  beforeId: string | null,
  positions?: Record<string, { x: number; y: number }>,
  layer: StyleLayer = "base",
) {
  const p = get().project;
  if (!p) return;
  const movable = ids.filter((id) => id !== p.rootId && id !== parentId && !isAncestor(p, id, parentId) && p.elements[id]);
  if (!movable.length) return;
  mutate((d) => {
    for (const id of movable) {
      const old = d.elements[d.elements[id].parentId!];
      old.children = old.children.filter((c) => c !== id);
    }
    const parent = d.elements[parentId];
    let at = beforeId ? parent.children.indexOf(beforeId) : -1;
    if (at < 0) at = parent.children.length;
    parent.children.splice(at, 0, ...movable);
    for (const id of movable) {
      d.elements[id].parentId = parentId;
      const pos = positions?.[id];
      if (pos) {
        const target = layerOf(d.elements[id], layer);
        target.x = Math.round(pos.x);
        target.y = Math.round(pos.y);
        if (layer !== "base") {
          d.elements[id].style.x ??= Math.round(pos.x);
          d.elements[id].style.y ??= Math.round(pos.y);
        }
      }
    }
  });
}

/** Returns elements to their parent's flow: clears pinning and anchors on every layer. */
export function unpin(ids: string[]) {
  mutate((d) => {
    for (const id of ids) {
      const el = d.elements[id];
      if (!el) continue;
      for (const layer of [el.style, el.responsive.tablet, el.responsive.mobile]) {
        if (!layer) continue;
        delete layer.pinned;
        delete layer.anchor;
      }
    }
  });
}

/** Moves an element one step up/down among its siblings (also changes stacking order). */
export function reorder(id: string, delta: number) {
  const p = get().project;
  const el = p?.elements[id];
  if (!p || !el?.parentId) return;
  const siblings = p.elements[el.parentId].children;
  const i = siblings.indexOf(id);
  const j = Math.max(0, Math.min(siblings.length - 1, i + delta));
  if (i === j) return;
  mutate((d) => {
    const list = d.elements[el.parentId!].children;
    list.splice(i, 1);
    list.splice(j, 0, id);
  });
}

export function groupSelection(rects?: Record<string, Rect>) {
  const p = get().project;
  if (!p) return;
  const ids = get().selection.filter((id) => id !== p.rootId);
  if (!ids.length) return;
  const parentId = p.elements[ids[0]].parentId;
  if (!ids.every((id) => p.elements[id].parentId === parentId)) {
    toast("Group needs elements with the same parent", "error");
    return;
  }
  const container = createElement("container");
  container.name = uniqueName(p, "Group");
  let groupId: string | null = null;
  mutate((d) => {
    groupId = groupElements(d, ids, container, rects);
  });
  if (groupId) set({ selection: [groupId] });
}

export function ungroupSelection(rects?: Record<string, Rect>) {
  const p = get().project;
  if (!p) return;
  const id = get().selection[0];
  const el = id ? p.elements[id] : undefined;
  if (!el || !isContainerType(el.type) || el.type === "page") return;
  let lifted: string[] = [];
  mutate((d) => {
    lifted = ungroupElement(d, id, rects);
  });
  set({ selection: lifted });
}

export function wrapIn(type: "flex" | "stack" | "grid" | "container", rects?: Record<string, Rect>) {
  const p = get().project;
  if (!p) return;
  const ids = get().selection.filter((id) => id !== p.rootId);
  if (!ids.length) return;
  const parentId = p.elements[ids[0]].parentId!;
  if (!ids.every((id) => p.elements[id].parentId === parentId)) return;
  const wrapper = createElement(type);
  wrapper.name = uniqueName(p, wrapper.name);
  const parent = p.elements[parentId];
  mutate((d) => {
    const first = Math.min(...ids.map((id) => parent.children.indexOf(id)));
    if (parent.style.display === "free") {
      const r = rects?.[ids[0]];
      wrapper.style.x = Math.round(r?.x ?? d.elements[ids[0]].style.x ?? 0);
      wrapper.style.y = Math.round(r?.y ?? d.elements[ids[0]].style.y ?? 0);
    }
    insertElement(d, wrapper, parentId, first);
    const ordered = parent.children.filter((c) => ids.includes(c));
    for (const id of ordered) moveElement(d, id, wrapper.id);
  });
  set({ selection: [wrapper.id] });
}

export function renameElement(id: string, name: string) {
  const trimmed = name.trim();
  if (!trimmed) return;
  mutate((d) => {
    if (d.elements[id]) d.elements[id].name = trimmed;
  });
}

export function toggleLocked(id: string) {
  mutate((d) => {
    const el = d.elements[id];
    if (el) el.locked = !el.locked;
  });
}

export function toggleCollapsed(id: string) {
  mutate((d) => {
    const el = d.elements[id];
    if (el) el.collapsed = !el.collapsed;
  }, { key: `collapse:${id}` });
}

function layerOf(el: ElementNode | import("immer").Draft<ElementNode>, layer: StyleLayer): StyleProps {
  if (layer === "base") return el.style;
  if (layer === "hover") return (el.hover ??= {});
  return (el.responsive[layer] ??= {});
}

/** Sets style values on the current edit layer (breakpoint / hover). */
export function setStyle(ids: string[], patch: Partial<StyleProps>, opts: { layer?: StyleLayer; key?: string; transient?: boolean } = {}) {
  const s = get();
  const layer = opts.layer ?? layerFor(s.breakpoint, s.hoverState);
  mutate(
    (d) => {
      for (const id of ids) {
        const el = d.elements[id];
        if (!el) continue;
        const target = layerOf(el, layer) as Record<string, unknown>;
        for (const [k, v] of Object.entries(patch)) {
          if (v === undefined) delete target[k];
          else target[k] = v;
        }
      }
    },
    { key: opts.key ?? `style:${ids.join(",")}:${Object.keys(patch).join(",")}:${layer}`, transient: opts.transient },
  );
}

/** Applies a per-element computed style patch (e.g. nudging positions) as one step. */
export function mutateEach(ids: string[], patchFor: (el: ElementNode) => Partial<StyleProps>, layer: StyleLayer, key = "nudge") {
  const p = get().project;
  if (!p) return;
  const patches = new Map(ids.filter((id) => p.elements[id]).map((id) => [id, patchFor(p.elements[id])]));
  mutate(
    (d) => {
      for (const [id, patch] of patches) Object.assign(layerOf(d.elements[id], layer), patch);
    },
    { key },
  );
}

/** Removes overrides for keys on a responsive/hover layer. */
export function resetStyle(ids: string[], keys: (keyof StyleProps)[], layer: StyleLayer) {
  mutate((d) => {
    for (const id of ids) {
      const el = d.elements[id];
      if (!el) continue;
      const target = (layer === "base" ? el.style : layer === "hover" ? el.hover : el.responsive[layer]) as Record<string, unknown> | undefined;
      if (!target) continue;
      for (const k of keys) delete target[k];
    }
  });
}

export function setProps(id: string, patch: Partial<ElementProps>, key?: string) {
  mutate(
    (d) => {
      const el = d.elements[id];
      if (!el) return;
      Object.assign(el.props, patch);
    },
    { key: key ?? `props:${id}:${Object.keys(patch).join(",")}` },
  );
}

export function changeType(id: string, type: ElementType) {
  mutate((d) => {
    const el = d.elements[id];
    if (!el) return;
    const fresh = createElement(type);
    el.type = type;
    el.style.display = fresh.style.display;
    el.style.flexDirection = fresh.style.flexDirection;
    el.style.gridColumns = fresh.style.gridColumns;
    el.style.gap = el.style.gap ?? fresh.style.gap;
  });
}

// ───────────────────────────────────────── Assets

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

export async function importAssets(files: FileList | File[]): Promise<string[]> {
  const ids: string[] = [];
  const list = Array.from(files).filter((f) => /^(image|video|audio)\//.test(f.type));
  if (!list.length) {
    toast("Only images, video and audio can be imported", "error");
    return ids;
  }
  const loaded = await Promise.all(
    list.map(async (f) => ({ id: uid("a"), name: f.name, mime: f.type, size: f.size, data: await readFileAsDataUrl(f) })),
  );
  mutate((d) => {
    for (const a of loaded) {
      d.assets[a.id] = a;
      ids.push(a.id);
    }
  });
  const big = loaded.filter((a) => a.size > 8 * 1024 * 1024);
  if (big.length) toast(`${big.length} large file(s) embedded — project file size will grow`, "info");
  return ids;
}

export function removeAsset(id: string) {
  mutate((d) => {
    delete d.assets[id];
  });
}

export function renameAsset(id: string, name: string) {
  mutate((d) => {
    if (d.assets[id] && name.trim()) d.assets[id].name = name.trim();
  });
}

export function assetSrc(p: Project, ref: string | undefined): string {
  if (!ref) return "";
  if (ref.startsWith("asset:")) return p.assets[ref.slice(6)]?.data ?? "";
  return ref;
}

// ───────────────────────────────────────── Node graph

export function addNode(type: string, position: { x: number; y: number }, elementId?: string): string | null {
  const def = nodeDef(type);
  if (!def) return null;
  const node: GraphNode = { id: uid("n"), type, position: { x: Math.round(position.x), y: Math.round(position.y) }, values: {} };
  if (def.reference) {
    const sel = get().selection[0];
    const p = get().project!;
    const candidate = elementId ?? sel;
    const el = candidate ? p.elements[candidate] : undefined;
    if (el && referenceTypeFor(el.type) === type) node.elementId = el.id;
  }
  mutate((d) => {
    d.graph.nodes.push(node);
  });
  set({ nodeSelection: [node.id] });
  return node.id;
}

/** Creates a real element on the page and a reference node for it. */
export function addElementWithNode(type: ElementType, position: { x: number; y: number }): string | null {
  const p = get().project;
  if (!p) return null;
  const parentId = primaryParent(p);
  const elId = addElement(type, { parentId });
  if (!elId) return null;
  const node: GraphNode = {
    id: uid("n"),
    type: referenceTypeFor(type),
    position: { x: Math.round(position.x), y: Math.round(position.y) },
    values: {},
    elementId: elId,
  };
  mutate((d) => {
    d.graph.nodes.push(node);
  }, { key: `addnode:${elId}` });
  set({ nodeSelection: [node.id] });
  return node.id;
}

export function setNodeElement(nodeId: string, elementId: string | undefined) {
  mutate((d) => {
    const n = d.graph.nodes.find((x) => x.id === nodeId);
    if (!n) return;
    n.elementId = elementId;
    // Inputs depend on the element type: drop edges that no longer fit.
    d.graph.edges = d.graph.edges.filter((e) => e.target !== nodeId || e.targetHandle === "style" || e.targetHandle === "visible");
  });
}

export function setNodeValue(nodeId: string, key: string, value: unknown, transient = false) {
  mutate(
    (d) => {
      const n = d.graph.nodes.find((x) => x.id === nodeId);
      if (!n) return;
      if (value === undefined) delete n.values[key];
      else n.values[key] = value;
    },
    { key: `nodeval:${nodeId}:${key}`, transient },
  );
}

export function moveNodes(positions: Record<string, { x: number; y: number }>, transient: boolean) {
  mutate(
    (d) => {
      for (const n of d.graph.nodes) {
        const pos = positions[n.id];
        if (pos) n.position = { x: Math.round(pos.x), y: Math.round(pos.y) };
      }
    },
    { transient, key: "movenodes" },
  );
}

export function removeNodes(ids: string[]) {
  if (!ids.length) return;
  const set_ = new Set(ids);
  mutate((d) => {
    d.graph.nodes = d.graph.nodes.filter((n) => !set_.has(n.id));
    d.graph.edges = d.graph.edges.filter((e) => !set_.has(e.source) && !set_.has(e.target));
  });
  set({ nodeSelection: [] });
}

export function duplicateNodes(ids: string[]) {
  const p = get().project;
  if (!p || !ids.length) return;
  const map = new Map<string, string>();
  const clones: GraphNode[] = [];
  for (const n of p.graph.nodes) {
    if (!ids.includes(n.id)) continue;
    const id = uid("n");
    map.set(n.id, id);
    clones.push({ ...structuredClone(n), id, position: { x: n.position.x + 40, y: n.position.y + 40 } });
  }
  const edges = p.graph.edges
    .filter((e) => map.has(e.source) && map.has(e.target))
    .map((e) => ({ ...e, id: uid("w"), source: map.get(e.source)!, target: map.get(e.target)! }));
  mutate((d) => {
    d.graph.nodes.push(...clones);
    d.graph.edges.push(...edges);
  });
  set({ nodeSelection: clones.map((c) => c.id) });
}

export function connect(c: Connection): boolean {
  const p = get().project;
  if (!p) return false;
  const v = validateConnection(p, c);
  if (!v.ok) {
    toast(v.reason, "error");
    return false;
  }
  const dst = p.graph.nodes.find((n) => n.id === c.target)!;
  const def = nodeDef(dst.type)!;
  const src = p.graph.nodes.find((n) => n.id === c.source)!;
  const socket = (def.dynamicInputs?.(dst, p) ?? def.inputs).find((s) => s.id === c.targetHandle)!;

  if (socket.structural) {
    const parent = p.elements[dst.elementId!];
    const child = p.elements[src.elementId!];
    const positions =
      parent.style.display === "free" ? { [child.id]: { x: 24 + parent.children.length * 16, y: 24 + parent.children.length * 16 } } : undefined;
    moveElements([child.id], parent.id, undefined, positions);
    return true;
  }
  mutate((d) => {
    d.graph.edges = d.graph.edges.filter((e) => {
      if (e.target !== c.target || e.targetHandle !== c.targetHandle) return true;
      if (!socket.multi) return false;
      return !(e.source === c.source && e.sourceHandle === c.sourceHandle);
    });
    d.graph.edges.push({ id: uid("w"), ...c });
  });
  return true;
}

export const STRUCT_PREFIX = "struct:";

export function removeEdges(ids: string[]) {
  const p = get().project;
  if (!p || !ids.length) return;
  const structural = ids.filter((id) => id.startsWith(STRUCT_PREFIX));
  const normal = new Set(ids.filter((id) => !id.startsWith(STRUCT_PREFIX)));
  mutate((d) => {
    if (normal.size) d.graph.edges = d.graph.edges.filter((e) => !normal.has(e.id));
    for (const sid of structural) {
      const [, , childId] = sid.split(":");
      const child = d.elements[childId];
      const container = child?.parentId ? d.elements[child.parentId] : undefined;
      if (!child || !container?.parentId) continue;
      const grand = d.elements[container.parentId];
      const idx = grand.children.indexOf(container.id) + 1;
      moveElement(d, childId, grand.id, idx);
      if (grand.style.display === "free") {
        child.style.x = (container.style.x ?? 0) + (child.style.x ?? 0);
        child.style.y = (container.style.y ?? 0) + (child.style.y ?? 0) + 24;
      }
    }
  });
}

// ───────────────────────────────────────── Project settings

export function updateSettings(patch: Partial<Project["settings"]>) {
  mutate(
    (d) => {
      Object.assign(d.settings, patch);
    },
    { key: `settings:${Object.keys(patch).join(",")}` },
  );
}

export function renameProject(name: string) {
  const t = name.trim();
  if (!t) return;
  mutate((d) => {
    d.name = t;
  });
}
