/**
 * Commands shared by menus, context menus and keyboard shortcuts.
 */
import {
  ArrowDownToLine,
  ArrowUpToLine,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Eye,
  EyeOff,
  Group,
  Lock,
  LockOpen,
  Network,
  Rows3,
  Scissors,
  Trash2,
  Ungroup,
  Columns3,
  CornerLeftUp,
} from "lucide-react";
import { relativeRects, rectsRelativeTo } from "@/canvas/geometry";
import { displayOf, layerFor, readLayer, styleAt } from "@/core/codegen/style";
import { referenceTypeFor } from "@/core/graph/registry";
import { isAnchored, isContainerType } from "@/core/model/types";
import * as A from "@/store/actions";
import { get, set } from "@/store/editor";
import type { MenuItem } from "@/ui/primitives";

export function groupSelected() {
  A.groupSelection(relativeRects(get().selection));
}

export function ungroupSelected() {
  const p = get().project;
  const id = get().selection[0];
  const el = p && id ? p.elements[id] : undefined;
  if (!p || !el?.parentId) return;
  A.ungroupSelection(rectsRelativeTo(el.children, el.parentId));
}

export function wrapSelected(type: "flex" | "stack" | "grid" | "container") {
  A.wrapIn(type, relativeRects(get().selection));
}

export function selectParent() {
  const p = get().project;
  const id = get().selection[0];
  const parent = p && id ? p.elements[id]?.parentId : null;
  if (parent && parent !== p!.rootId) A.select([parent]);
  else A.select([]);
}

export function selectAllSiblings() {
  const p = get().project;
  if (!p) return;
  const id = get().selection[0];
  const parentId = id ? p.elements[id]?.parentId ?? p.rootId : p.rootId;
  A.select(p.elements[parentId].children.filter((c) => !p.elements[c].locked));
}

export function toggleVisibility(ids: string[] = get().selection) {
  const s = get();
  const p = s.project;
  if (!p || !ids.length) return;
  const layer = layerFor(s.breakpoint, false);
  const hidden = !!readLayer(p.elements[ids[0]], layer)?.hidden || (layer !== "base" && !!p.elements[ids[0]].style.hidden && readLayer(p.elements[ids[0]], layer)?.hidden !== false);
  A.setStyle(ids, { hidden: hidden ? (layer === "base" ? undefined : false) : true }, { layer, key: `vis:${Date.now()}` });
}

export function nudge(dx: number, dy: number) {
  const s = get();
  const p = s.project;
  if (!p) return;
  // Anything positioned can be nudged: children of free containers, pinned or anchored elements.
  const ids = s.selection.filter((id) => {
    const el = p.elements[id];
    const parent = p.elements[el?.parentId ?? ""];
    if (!el || !parent || el.locked) return false;
    const st = styleAt(el, s.breakpoint);
    return displayOf(parent, s.breakpoint) === "free" || !!st.pinned || isAnchored(st.anchor);
  });
  if (!ids.length) return;
  const layer = layerFor(s.breakpoint, false);
  const rel = relativeRects(ids);
  A.mutateEach(ids, (el) => {
    const cur = styleAt(el, s.breakpoint);
    // Nudging an anchored element unlocks it at its current spot.
    if (isAnchored(cur.anchor) && rel[el.id])
      return { x: Math.round(rel[el.id].x) + dx, y: Math.round(rel[el.id].y) + dy, anchor: layer === "base" ? undefined : "none" };
    return { x: (cur.x ?? 0) + dx, y: (cur.y ?? 0) + dy };
  }, layer);
}

export function addToNodeGraph(ids: string[] = get().selection) {
  const p = get().project;
  if (!p || !ids.length) return;
  const maxY = p.graph.nodes.reduce((m, n) => Math.max(m, n.position.y), -200);
  let last: string | null = null;
  ids.forEach((id, i) => {
    const el = p.elements[id];
    if (!el) return;
    last = A.addNode(referenceTypeFor(el.type), { x: 0, y: maxY + 200 + i * 140 }, id);
  });
  set({ workspace: "nodes", nodeSelection: last ? [last] : [] });
}

/** Context menu for elements (canvas and layer tree). */
export function elementMenu(id: string): MenuItem[] {
  const s = get();
  const p = s.project!;
  const el = p.elements[id];
  const isRoot = id === p.rootId;
  if (!s.selection.includes(id)) A.select([id]);
  const container = isContainerType(el.type);
  const layer = layerFor(s.breakpoint, false);
  const hidden = !!(layer === "base" ? el.style.hidden : readLayer(el, layer)?.hidden ?? el.style.hidden);
  return [
    { label: "Cut", icon: Scissors, shortcut: "Ctrl X", onSelect: A.cutElements, disabled: isRoot },
    { label: "Copy", icon: Copy, shortcut: "Ctrl C", onSelect: () => A.copyElements(), disabled: isRoot },
    { label: "Paste", icon: ClipboardPaste, shortcut: "Ctrl V", onSelect: A.pasteElements, disabled: !s.clipboard },
    { label: "Duplicate", icon: CopyPlus, shortcut: "Ctrl D", onSelect: () => A.duplicateElements(), disabled: isRoot },
    { separator: true },
    { label: "Group in container", icon: Group, shortcut: "Ctrl G", onSelect: groupSelected, disabled: isRoot },
    { label: "Wrap in flex row", icon: Columns3, onSelect: () => wrapSelected("flex"), disabled: isRoot },
    { label: "Wrap in stack", icon: Rows3, onSelect: () => wrapSelected("stack"), disabled: isRoot },
    { label: "Ungroup", icon: Ungroup, shortcut: "Ctrl Shift G", onSelect: ungroupSelected, disabled: !container || isRoot || !el.children.length },
    { separator: true },
    { label: "Bring forward", icon: ArrowUpToLine, shortcut: "Ctrl ]", onSelect: () => A.reorder(id, 1), disabled: isRoot },
    { label: "Send backward", icon: ArrowDownToLine, shortcut: "Ctrl [", onSelect: () => A.reorder(id, -1), disabled: isRoot },
    { label: "Select parent", icon: CornerLeftUp, shortcut: "Esc", onSelect: selectParent, disabled: isRoot },
    { separator: true },
    { label: hidden ? "Show" : "Hide", icon: hidden ? Eye : EyeOff, shortcut: "Ctrl H", onSelect: () => toggleVisibility([id]), disabled: isRoot },
    { label: el.locked ? "Unlock" : "Lock", icon: el.locked ? LockOpen : Lock, shortcut: "Ctrl L", onSelect: () => A.toggleLocked(id), disabled: isRoot },
    { label: "Add to node graph", icon: Network, onSelect: () => addToNodeGraph(get().selection.length ? get().selection : [id]) },
    { separator: true },
    { label: "Delete", icon: Trash2, shortcut: "Del", danger: true, onSelect: () => A.deleteElements(), disabled: isRoot },
  ];
}
