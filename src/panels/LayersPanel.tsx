/**
 * Outliner: the element hierarchy as a tree. Supports collapsing, renaming,
 * visibility / lock toggles, multi-select and drag-to-reorder / reparent.
 */
import { useEffect, useRef, useState } from "react";
import { ChevronRight, Eye, EyeOff, Lock, LockOpen } from "lucide-react";
import { layerFor, readLayer } from "@/core/codegen/style";
import { isAncestor } from "@/core/model/tree";
import { isContainerType, type ElementNode, type Project } from "@/core/model/types";
import * as A from "@/store/actions";
import { get, useEditor } from "@/store/editor";
import { openMenu } from "@/ui/primitives";
import { cn } from "@/ui/cn";
import { elementMenu, toggleVisibility } from "@/shell/commands";
import { ELEMENT_ICONS } from "./icons";

type DropPos = "before" | "after" | "inside";

function isHiddenAt(el: ElementNode, layer: ReturnType<typeof layerFor>): boolean {
  if (layer === "base") return !!el.style.hidden;
  const tablet = el.responsive.tablet?.hidden;
  const own = readLayer(el, layer)?.hidden;
  if (own !== undefined) return own;
  if (layer === "mobile" && tablet !== undefined) return tablet;
  return !!el.style.hidden;
}

function Row({
  id,
  depth,
  drop,
  setDrop,
}: {
  id: string;
  depth: number;
  drop: { id: string; pos: DropPos } | null;
  setDrop: (d: { id: string; pos: DropPos } | null) => void;
}) {
  const el = useEditor((s) => s.project?.elements[id]);
  const rootId = useEditor((s) => s.project?.rootId);
  const selected = useEditor((s) => s.selection.includes(id));
  const hovered = useEditor((s) => s.hovered === id);
  const layer = useEditor((s) => layerFor(s.breakpoint, false));
  const [renaming, setRenaming] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (selected) ref.current?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  if (!el) return null;
  const Icon = ELEMENT_ICONS[el.type];
  const container = isContainerType(el.type);
  const isRoot = id === rootId;
  const hidden = isHiddenAt(el, layer);
  const dropHere = drop?.id === id ? drop.pos : null;

  const onDragOver = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes("application/x-modulo-layer")) return;
    e.preventDefault();
    e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect();
    const t = (e.clientY - r.top) / r.height;
    let pos: DropPos = t < 0.3 ? "before" : t > 0.7 ? "after" : container ? "inside" : t < 0.5 ? "before" : "after";
    if (isRoot) pos = "inside";
    setDrop({ id, pos });
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const ids: string[] = JSON.parse(e.dataTransfer.getData("application/x-modulo-layer") || "[]");
    const p = get().project!;
    setDrop(null);
    if (!ids.length || ids.includes(id) || ids.some((x) => isAncestor(p, x, id))) return;
    const pos = dropHere ?? "inside";
    if (pos === "inside") {
      const freePositions = p.elements[id].style.display === "free" ? Object.fromEntries(ids.map((x, i) => [x, { x: 24 + i * 16, y: 24 + i * 16 }])) : undefined;
      const keepPos = ids.every((x) => p.elements[x].parentId === id);
      A.placeElements(ids, id, null, keepPos ? undefined : freePositions);
    } else {
      const parentId = el.parentId!;
      const siblings = p.elements[parentId].children.filter((c) => !ids.includes(c));
      const before = pos === "before" ? id : siblings[siblings.indexOf(id) + 1] ?? null;
      const free = p.elements[parentId].style.display === "free";
      const positions = free
        ? Object.fromEntries(ids.filter((x) => p.elements[x].parentId !== parentId).map((x, i) => [x, { x: 24 + i * 16, y: 24 + i * 16 }]))
        : undefined;
      A.placeElements(ids, parentId, before, positions);
    }
  };

  return (
    <>
      <div
        ref={ref}
        draggable={!isRoot && !renaming}
        onDragStart={(e) => {
          const sel = get().selection.includes(id) ? get().selection.filter((x) => x !== rootId) : [id];
          e.dataTransfer.setData("application/x-modulo-layer", JSON.stringify(sel));
          e.dataTransfer.setData("application/x-modulo-element-ref", id);
          e.dataTransfer.effectAllowed = "copyMove";
        }}
        onDragOver={onDragOver}
        onDragLeave={() => dropHere && setDrop(null)}
        onDrop={onDrop}
        onDragEnd={() => setDrop(null)}
        onPointerEnter={() => A.setHovered(id)}
        onPointerLeave={() => A.setHovered(null)}
        onClick={(e) => {
          if (isRoot) A.select([id]);
          else A.select([id], e.shiftKey || e.ctrlKey || e.metaKey);
        }}
        onDoubleClick={() => !isRoot && setRenaming(true)}
        onContextMenu={(e) => {
          e.preventDefault();
          openMenu(e.clientX, e.clientY, elementMenu(id));
        }}
        className={cn(
          "group relative flex h-[24px] items-center gap-1 rounded-[5px] pr-1 text-[11.5px]",
          selected ? "bg-accent-soft text-fg" : hovered ? "bg-white/[0.04] text-fg" : "text-fg/85",
          dropHere === "inside" && "ring-1 ring-inset ring-accent",
          hidden && "opacity-50",
        )}
        style={{ paddingLeft: 4 + depth * 12 }}
      >
        {dropHere === "before" && <div className="absolute -top-px left-1 right-1 h-[2px] rounded bg-accent" />}
        {dropHere === "after" && <div className="absolute -bottom-px left-1 right-1 h-[2px] rounded bg-accent" />}
        <button
          type="button"
          className={cn("flex h-4 w-4 shrink-0 items-center justify-center text-fg-faint hover:text-fg", !(container && el.children.length) && "invisible")}
          onClick={(e) => {
            e.stopPropagation();
            A.toggleCollapsed(id);
          }}
        >
          <ChevronRight size={11} className={cn("transition-transform", !el.collapsed && "rotate-90")} />
        </button>
        <Icon size={13} strokeWidth={1.5} className={cn("shrink-0", selected ? "text-accent" : "text-fg-muted")} />
        {renaming ? (
          <input
            autoFocus
            defaultValue={el.name}
            className="field h-[19px] min-w-0 flex-1 px-1"
            onClick={(e) => e.stopPropagation()}
            onBlur={(e) => {
              A.renameElement(id, e.target.value);
              setRenaming(false);
            }}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              if (e.key === "Escape") setRenaming(false);
            }}
          />
        ) : (
          <span className="min-w-0 flex-1 truncate pl-0.5">{el.name}</span>
        )}
        {!isRoot && (
          <div className={cn("flex items-center", !(el.locked || hidden) && "opacity-0 group-hover:opacity-100")}>
            <button
              type="button"
              aria-label={hidden ? "Show" : "Hide"}
              className={cn("flex h-5 w-5 items-center justify-center rounded text-fg-faint hover:text-fg", !hidden && "invisible group-hover:visible")}
              onClick={(e) => {
                e.stopPropagation();
                toggleVisibility([id]);
              }}
            >
              {hidden ? <EyeOff size={12} /> : <Eye size={12} />}
            </button>
            <button
              type="button"
              aria-label={el.locked ? "Unlock" : "Lock"}
              className={cn("flex h-5 w-5 items-center justify-center rounded text-fg-faint hover:text-fg", !el.locked && "invisible group-hover:visible")}
              onClick={(e) => {
                e.stopPropagation();
                A.toggleLocked(id);
              }}
            >
              {el.locked ? <Lock size={11} /> : <LockOpen size={11} />}
            </button>
          </div>
        )}
      </div>
      {container && !el.collapsed && el.children.map((c) => <Row key={c} id={c} depth={depth + 1} drop={drop} setDrop={setDrop} />)}
    </>
  );
}

/** Expands collapsed ancestors so the selection is visible in the tree. */
function useRevealSelection() {
  const selection = useEditor((s) => s.selection);
  useEffect(() => {
    const p: Project | null = get().project;
    if (!p) return;
    const toOpen = new Set<string>();
    for (const id of selection) {
      let cur = p.elements[id]?.parentId;
      while (cur) {
        if (p.elements[cur]?.collapsed) toOpen.add(cur);
        cur = p.elements[cur]?.parentId ?? null;
      }
    }
    toOpen.forEach((id) => A.toggleCollapsed(id));
  }, [selection]);
}

export function LayersPanel() {
  const rootId = useEditor((s) => s.project?.rootId);
  const count = useEditor((s) => (s.project ? Object.keys(s.project.elements).length : 0));
  const [drop, setDrop] = useState<{ id: string; pos: DropPos } | null>(null);
  useRevealSelection();
  if (!rootId) return null;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between px-3 pb-1.5">
        <span className="section-title">Hierarchy</span>
        <span className="text-[10.5px] text-fg-faint tabular-nums">{count - 1} elements</span>
      </div>
      <div
        className="scroll-thin min-h-0 flex-1 overflow-y-auto px-1.5 pb-2"
        onClick={(e) => e.target === e.currentTarget && A.select([])}
      >
        <Row id={rootId} depth={0} drop={drop} setDrop={setDrop} />
      </div>
    </div>
  );
}
