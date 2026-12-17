/**
 * DOM measurement helpers for the canvas. Element rects are read from the
 * rendered artboard so that guides and hit-testing match real CSS layout.
 */
import type { Rect } from "@/core/model/tree";
import { get } from "@/store/editor";

export function domOf(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-artboard] [data-mid="${id}"], [data-artboard][data-mid="${id}"]`);
}

export function artboardEl(): HTMLElement | null {
  return document.querySelector<HTMLElement>("[data-artboard]");
}

/** Element rect in artboard ("world") coordinates. */
export function worldRect(id: string): Rect | null {
  const el = domOf(id);
  const board = artboardEl();
  if (!el || !board) return null;
  const z = get().viewport.zoom;
  const r = el.getBoundingClientRect();
  const b = board.getBoundingClientRect();
  return { x: (r.left - b.left) / z, y: (r.top - b.top) / z, w: r.width / z, h: r.height / z };
}

/** Screen rect (client coordinates). */
export function screenRect(id: string): DOMRect | null {
  return domOf(id)?.getBoundingClientRect() ?? null;
}

/** Offset of an element's padding box origin, in world coordinates (where absolute children start). */
export function contentOrigin(id: string): { x: number; y: number } | null {
  const el = domOf(id);
  const r = worldRect(id);
  if (!el || !r) return null;
  const cs = getComputedStyle(el);
  return { x: r.x + parseFloat(cs.borderLeftWidth || "0"), y: r.y + parseFloat(cs.borderTopWidth || "0") };
}

/** Rects relative to each element's parent padding box (i.e. CSS left/top). */
export function relativeRects(ids: string[]): Record<string, Rect> {
  const p = get().project;
  const out: Record<string, Rect> = {};
  if (!p) return out;
  for (const id of ids) {
    const parentId = p.elements[id]?.parentId;
    const r = worldRect(id);
    const o = parentId ? contentOrigin(parentId) : null;
    if (r && o) out[id] = { x: r.x - o.x, y: r.y - o.y, w: r.w, h: r.h };
  }
  return out;
}

/** Rects of children of a container, relative to the container itself (for ungrouping, relative to its parent). */
export function rectsRelativeTo(ids: string[], containerId: string): Record<string, Rect> {
  const out: Record<string, Rect> = {};
  const o = contentOrigin(containerId);
  if (!o) return out;
  for (const id of ids) {
    const r = worldRect(id);
    if (r) out[id] = { x: r.x - o.x, y: r.y - o.y, w: r.w, h: r.h };
  }
  return out;
}

/**
 * Width to keep when an element leaves the flow (becomes absolute). A block that
 * filled its parent would otherwise shrink to its content, so it keeps its
 * measured width; content-sized elements stay auto so edits can still grow them.
 */
export function pinnedWidth(id: string, current: string | undefined): string | undefined {
  if (current && current !== "auto") return undefined;
  const p = get().project;
  const parentId = p?.elements[id]?.parentId;
  const el = domOf(id);
  const parent = parentId ? domOf(parentId) : null;
  if (!el || !parent) return undefined;
  const cs = getComputedStyle(parent);
  const inner = parent.clientWidth - parseFloat(cs.paddingLeft || "0") - parseFloat(cs.paddingRight || "0");
  const w = el.offsetWidth;
  return w >= inner - 1 ? `${Math.round(w)}px` : undefined;
}
