import type { Breakpoint } from "@/core/model/types";
import { get, set } from "@/store/editor";

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 8;
export const LEFT_PANEL = 252;
export const RIGHT_PANEL = 284;

export function viewportEl(): HTMLElement | null {
  return document.querySelector<HTMLElement>("[data-canvas-viewport]");
}

export function artboardWidth(bp: Breakpoint = get().breakpoint): number {
  const s = get().project?.settings;
  if (!s) return 1280;
  return bp === "desktop" ? s.desktopWidth : bp === "tablet" ? s.tabletWidth : s.mobileWidth;
}

/** Zooms around a point given in viewport-local screen coordinates. */
export function zoomTo(zoom: number, anchor?: { x: number; y: number }) {
  const vp = get().viewport;
  const el = viewportEl();
  const a = anchor ?? (el ? { x: el.clientWidth / 2, y: el.clientHeight / 2 } : { x: 0, y: 0 });
  const z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
  const wx = (a.x - vp.x) / vp.zoom;
  const wy = (a.y - vp.y) / vp.zoom;
  set({ viewport: { zoom: z, x: a.x - wx * z, y: a.y - wy * z } });
}

export function zoomBy(factor: number, anchor?: { x: number; y: number }) {
  zoomTo(get().viewport.zoom * factor, anchor);
}

export function panBy(dx: number, dy: number) {
  const vp = get().viewport;
  set({ viewport: { ...vp, x: vp.x + dx, y: vp.y + dy } });
}

export function requestFit() {
  set({ fitRequest: get().fitRequest + 1 });
}

/** Fits the artboard into the visible canvas area (between the floating panels). */
export function fitArtboard() {
  const el = viewportEl();
  if (!el) return;
  const s = get();
  const left = s.leftOpen ? LEFT_PANEL : 0;
  const right = s.rightOpen ? RIGHT_PANEL : 0;
  const availW = el.clientWidth - left - right - 64;
  const w = artboardWidth();
  const zoom = Math.max(MIN_ZOOM, Math.min(1, availW / w));
  set({ viewport: { zoom, x: left + 32 + (availW - w * zoom) / 2, y: 56 } });
}

/** Screen (client) → world (artboard) coordinates. */
export function clientToWorld(cx: number, cy: number): { x: number; y: number } {
  const el = viewportEl();
  const r = el?.getBoundingClientRect() ?? { left: 0, top: 0 };
  const vp = get().viewport;
  return { x: (cx - r.left - vp.x) / vp.zoom, y: (cy - r.top - vp.y) / vp.zoom };
}
