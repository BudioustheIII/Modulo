/**
 * Hit-testing helpers shared by canvas dragging and drops from the sidebar.
 */
import { displayOf, styleAt } from "@/core/codegen/style";
import { isAncestor } from "@/core/model/tree";
import { isContainerType, type Project } from "@/core/model/types";
import { graphResultOf } from "@/store/derived";
import { get } from "@/store/editor";
import { artboardEl, screenRect } from "./geometry";

export interface Line {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** Deepest unlocked container under a client point, skipping excluded subtrees. */
export function containerAt(cx: number, cy: number, exclude: string[] = []): string | null {
  const p = get().project;
  const board = artboardEl();
  if (!p || !board) return null;
  for (const node of document.elementsFromPoint(cx, cy)) {
    if (!board.contains(node)) continue;
    const id = node.getAttribute("data-mid");
    if (!id) continue;
    const el = p.elements[id];
    if (!el) continue;
    if (exclude.some((x) => x === id || isAncestor(p, x, id))) continue;
    if (isContainerType(el.type) && !el.locked && !isLockedPath(p, id)) return id;
  }
  const r = board.getBoundingClientRect();
  if (cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom) return p.rootId;
  return null;
}

function isLockedPath(p: Project, id: string): boolean {
  let cur = p.elements[id]?.parentId;
  while (cur) {
    if (p.elements[cur]?.locked) return true;
    cur = p.elements[cur]?.parentId ?? null;
  }
  return false;
}

export function isFreeAt(containerId: string): boolean {
  const s = get();
  const p = s.project!;
  const el = p.elements[containerId];
  return displayOf(el, s.breakpoint, graphResultOf(p).overrides[containerId]?.style) === "free";
}

/** Where a drop would land inside a flow container: the sibling to insert before, and an indicator line (client coords). */
export function flowInsertion(containerId: string, cx: number, cy: number, exclude: string[] = []): { beforeId: string | null; line: Line | null } {
  const s = get();
  const p = s.project!;
  const el = p.elements[containerId];
  const gs = graphResultOf(p).overrides[containerId]?.style;
  const disp = displayOf(el, s.breakpoint, gs);
  const st = styleAt(el, s.breakpoint, gs);
  const horizontal = disp === "flex" && (!st.flexDirection || st.flexDirection.startsWith("row"));
  const grid = disp === "grid";
  const kids = el.children
    .filter((c) => !exclude.includes(c) && p.elements[c]?.type !== "css")
    .map((id) => ({ id, r: screenRect(id) }))
    .filter((k): k is { id: string; r: DOMRect } => !!k.r && k.r.width + k.r.height > 0);
  const cr = screenRect(containerId);
  if (!kids.length) {
    if (!cr) return { beforeId: null, line: null };
    return horizontal
      ? { beforeId: null, line: { x1: cr.left + 6, y1: cr.top + 4, x2: cr.left + 6, y2: cr.bottom - 4 } }
      : { beforeId: null, line: { x1: cr.left + 4, y1: cr.top + 6, x2: cr.right - 4, y2: cr.top + 6 } };
  }
  if (grid) {
    let best = kids[0];
    let bestD = Infinity;
    for (const k of kids) {
      const d = Math.hypot(cx - (k.r.left + k.r.width / 2), cy - (k.r.top + k.r.height / 2));
      if (d < bestD) {
        bestD = d;
        best = k;
      }
    }
    const before = cx < best.r.left + best.r.width / 2;
    const idx = kids.indexOf(best);
    const x = before ? best.r.left - 3 : best.r.right + 3;
    return { beforeId: before ? best.id : kids[idx + 1]?.id ?? null, line: { x1: x, y1: best.r.top, x2: x, y2: best.r.bottom } };
  }
  for (const k of kids) {
    const mid = horizontal ? k.r.left + k.r.width / 2 : k.r.top + k.r.height / 2;
    if ((horizontal ? cx : cy) < mid) {
      return horizontal
        ? { beforeId: k.id, line: { x1: k.r.left - 3, y1: k.r.top, x2: k.r.left - 3, y2: k.r.bottom } }
        : { beforeId: k.id, line: { x1: k.r.left, y1: k.r.top - 3, x2: k.r.right, y2: k.r.top - 3 } };
    }
  }
  const last = kids[kids.length - 1].r;
  return horizontal
    ? { beforeId: null, line: { x1: last.right + 3, y1: last.top, x2: last.right + 3, y2: last.bottom } }
    : { beforeId: null, line: { x1: last.left, y1: last.bottom + 3, x2: last.right, y2: last.bottom + 3 } };
}
