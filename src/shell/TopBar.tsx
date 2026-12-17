import { useEffect, useState } from "react";
import {
  Copy,
  Download,
  FilePlus2,
  FolderOpen,
  Minus,
  Play,
  Redo2,
  Save,
  Settings2,
  Square,
  Undo2,
  X,
  SaveAll,
  FolderX,
  History,
  Scissors,
  ClipboardPaste,
  CopyPlus,
  Trash2,
  Group,
  Ungroup,
  Maximize,
  ZoomIn,
  ZoomOut,
  Grid3x3,
  Magnet,
  PanelLeft,
  PanelRight,
  Ruler,
} from "lucide-react";
import * as platform from "@/platform";
import * as A from "@/store/actions";
import { get, isDirty, redo, set, setPrefs, undo, useEditor } from "@/store/editor";
import { closeProject, openProjectAt, openProjectDialog, saveProject, saveProjectAs } from "@/store/persistence";
import { IconButton, openMenuBelow, type MenuItem } from "@/ui/primitives";
import { cn } from "@/ui/cn";
import { LogoMark } from "./Logo";
import { groupSelected, selectAllSiblings, ungroupSelected } from "./commands";
import { zoomBy, zoomTo, requestFit } from "@/canvas/viewport";

function useWindowMaximized() {
  const [max, setMax] = useState(false);
  useEffect(() => {
    if (!platform.isTauri) return;
    let unlisten: (() => void) | undefined;
    void platform.appWindow().then(async (w) => {
      setMax(await w.isMaximized());
      unlisten = await w.onResized(async () => setMax(await w.isMaximized()));
    });
    return () => unlisten?.();
  }, []);
  return max;
}

function SaveIndicator() {
  const s = {
    dirty: useEditor((st) => isDirty(st)),
    saveState: useEditor((st) => st.saveState),
    path: useEditor((st) => st.filePath),
  };
  const label = s.saveState === "saving" ? "Saving…" : s.saveState === "error" ? "Save failed" : s.dirty ? "Unsaved" : s.path ? "Saved" : "Not saved";
  return (
    <span className="flex items-center gap-1.5 text-[11px] text-fg-faint" data-tip={s.path ?? "This project has not been saved to disk yet"}>
      <span
        className={cn(
          "h-1.5 w-1.5 rounded-full",
          s.saveState === "error" ? "bg-danger" : s.saveState === "saving" ? "animate-pulse bg-fg-muted" : s.dirty || !s.path ? "bg-[#d8b25a]" : "bg-success/80",
        )}
      />
      {label}
    </span>
  );
}

function ProjectName() {
  const name = useEditor((s) => s.project?.name ?? "");
  const [editing, setEditing] = useState(false);
  if (editing)
    return (
      <input
        autoFocus
        defaultValue={name}
        className="field h-[22px] w-[200px] text-center text-[12px]"
        onBlur={(e) => {
          A.renameProject(e.target.value);
          setEditing(false);
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") setEditing(false);
        }}
      />
    );
  return (
    <button
      type="button"
      className="max-w-[260px] truncate rounded px-1.5 py-0.5 text-[12px] font-medium text-fg hover:bg-white/[0.05]"
      data-tip="Double-click to rename"
      onDoubleClick={() => setEditing(true)}
    >
      {name}
    </button>
  );
}

async function recentItems(): Promise<MenuItem[]> {
  const list = await platform.listRecent();
  if (!list.length) return [{ label: "No recent projects", disabled: true }];
  return list.slice(0, 8).map((r) => ({ label: r.name, icon: History, onSelect: () => void openProjectAt(r.path) }));
}

export function fileMenu(): MenuItem[] {
  const hasProject = !!get().project;
  return [
    { label: "New project…", icon: FilePlus2, shortcut: "Ctrl N", onSelect: () => set({ dialog: "new" }) },
    { label: "Open…", icon: FolderOpen, shortcut: "Ctrl O", onSelect: () => void openProjectDialog() },
    { separator: true },
    { label: "Save", icon: Save, shortcut: "Ctrl S", onSelect: () => void saveProject(), disabled: !hasProject },
    { label: platform.isTauri ? "Save as…" : "Download project", icon: SaveAll, shortcut: "Ctrl Shift S", onSelect: () => void saveProjectAs(), disabled: !hasProject },
    { separator: true },
    { label: "Export website…", icon: Download, shortcut: "Ctrl E", onSelect: () => set({ dialog: "export" }), disabled: !hasProject },
    { label: "Project settings…", icon: Settings2, onSelect: () => set({ dialog: "settings" }), disabled: !hasProject },
    { separator: true },
    { label: "Close project", icon: FolderX, onSelect: () => void closeProject(), disabled: !hasProject },
  ];
}

function editMenu(): MenuItem[] {
  const s = get();
  const sel = s.selection.length > 0;
  return [
    { label: "Undo", icon: Undo2, shortcut: "Ctrl Z", onSelect: undo, disabled: !s.past.length },
    { label: "Redo", icon: Redo2, shortcut: "Ctrl Shift Z", onSelect: redo, disabled: !s.future.length },
    { separator: true },
    { label: "Cut", icon: Scissors, shortcut: "Ctrl X", onSelect: A.cutElements, disabled: !sel },
    { label: "Copy", icon: Copy, shortcut: "Ctrl C", onSelect: () => A.copyElements(), disabled: !sel },
    { label: "Paste", icon: ClipboardPaste, shortcut: "Ctrl V", onSelect: A.pasteElements, disabled: !s.clipboard },
    { label: "Duplicate", icon: CopyPlus, shortcut: "Ctrl D", onSelect: () => A.duplicateElements(), disabled: !sel },
    { label: "Delete", icon: Trash2, shortcut: "Del", onSelect: () => A.deleteElements(), disabled: !sel },
    { separator: true },
    { label: "Select all", shortcut: "Ctrl A", onSelect: selectAllSiblings },
    { label: "Group", icon: Group, shortcut: "Ctrl G", onSelect: groupSelected, disabled: !sel },
    { label: "Ungroup", icon: Ungroup, shortcut: "Ctrl Shift G", onSelect: ungroupSelected, disabled: !sel },
  ];
}

function viewMenu(): MenuItem[] {
  const s = get();
  return [
    { label: "Zoom to fit", icon: Maximize, shortcut: "Shift 1", onSelect: requestFit },
    { label: "Actual size", shortcut: "Shift 0", onSelect: () => zoomTo(1) },
    { label: "Zoom in", icon: ZoomIn, shortcut: "Ctrl +", onSelect: () => zoomBy(1.25) },
    { label: "Zoom out", icon: ZoomOut, shortcut: "Ctrl −", onSelect: () => zoomBy(0.8) },
    { separator: true },
    { label: "Show grid", icon: Grid3x3, checked: s.prefs.showGrid, onSelect: () => setPrefs({ showGrid: !s.prefs.showGrid }) },
    { label: "Snap to grid", icon: Magnet, checked: s.prefs.snapToGrid, onSelect: () => setPrefs({ snapToGrid: !s.prefs.snapToGrid }) },
    { label: "Alignment guides", icon: Ruler, checked: s.prefs.guides, onSelect: () => setPrefs({ guides: !s.prefs.guides }) },
    { separator: true },
    { label: "Elements panel", icon: PanelLeft, checked: s.leftOpen, onSelect: () => set({ leftOpen: !s.leftOpen }) },
    { label: "Properties panel", icon: PanelRight, checked: s.rightOpen, onSelect: () => set({ rightOpen: !s.rightOpen }) },
    { separator: true },
    { label: "Design workspace", shortcut: "Ctrl 1", checked: s.workspace === "design", onSelect: () => set({ workspace: "design" }) },
    { label: "Nodes workspace", shortcut: "Ctrl 2", checked: s.workspace === "nodes", onSelect: () => set({ workspace: "nodes" }) },
  ];
}

function MenuButton({ label, items }: { label: string; items: () => MenuItem[] | Promise<MenuItem[]> }) {
  return (
    <button
      type="button"
      className="h-[24px] rounded-md px-2 text-[11.5px] text-fg-muted transition-colors hover:bg-white/[0.06] hover:text-fg"
      onClick={async (e) => {
        const el = e.currentTarget;
        openMenuBelow(el, await items(), 220);
      }}
    >
      {label}
    </button>
  );
}

export function TopBar() {
  const project = useEditor((s) => s.project);
  const workspace = useEditor((s) => s.workspace);
  const canUndo = useEditor((s) => s.past.length > 0);
  const canRedo = useEditor((s) => s.future.length > 0);
  const maximized = useWindowMaximized();

  return (
    <header
      data-tauri-drag-region
      className="relative z-30 flex h-10 shrink-0 items-center gap-1 border-b border-line bg-[rgb(12,12,12)] pl-3 pr-1"
    >
      <div className="flex items-center gap-2 pr-2" data-tauri-drag-region>
        <span className="text-fg">
          <LogoMark size={15} />
        </span>
        <span className="text-[12px] font-semibold tracking-[0.14em] text-fg" data-tauri-drag-region>
          MODULO
        </span>
      </div>
      <div className="mx-1 h-4 w-px bg-line" />
      <MenuButton label="File" items={async () => {
        const base = fileMenu();
        const recent = await recentItems();
        return [...base.slice(0, 2), { heading: "Recent" }, ...recent, ...base.slice(2)];
      }} />
      {project && <MenuButton label="Edit" items={editMenu} />}
      {project && <MenuButton label="View" items={viewMenu} />}

      {project && (
        <div className="ml-3 flex h-[26px] items-center gap-px rounded-md bg-white/[0.04] p-[2px]">
          {(["design", "nodes"] as const).map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => set({ workspace: w })}
              data-tip={w === "design" ? "Design workspace (Ctrl 1)" : "Node editor (Ctrl 2)"}
              className={cn(
                "h-full rounded-[5px] px-3 text-[11.5px] transition-colors",
                workspace === w ? "bg-white/[0.1] text-fg" : "text-fg-muted hover:text-fg",
              )}
            >
              {w === "design" ? "Design" : "Nodes"}
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-1 items-center justify-center gap-3" data-tauri-drag-region>
        {project && (
          <>
            <ProjectName />
            <SaveIndicator />
          </>
        )}
      </div>

      {project && (
        <div className="flex items-center gap-1">
          <IconButton icon={Undo2} tip="Undo (Ctrl Z)" disabled={!canUndo} onClick={undo} />
          <IconButton icon={Redo2} tip="Redo (Ctrl Shift Z)" disabled={!canRedo} onClick={redo} />
          <div className="mx-1.5 h-4 w-px bg-line" />
          <button
            type="button"
            data-tip="Preview (Ctrl P)"
            onClick={() => set({ previewOpen: true })}
            className="flex h-[26px] items-center gap-1.5 rounded-md px-2.5 text-[11.5px] text-fg-muted transition-colors hover:bg-white/[0.06] hover:text-fg"
          >
            <Play size={12} strokeWidth={1.8} />
            Preview
          </button>
          <button
            type="button"
            data-tip="Export website (Ctrl E)"
            onClick={() => set({ dialog: "export" })}
            className="flex h-[26px] items-center gap-1.5 rounded-md bg-fg px-2.5 text-[11.5px] font-medium text-[#0b0b0b] transition-colors hover:bg-white"
          >
            <Download size={12} strokeWidth={2} />
            Export
          </button>
          <IconButton icon={Settings2} tip="Settings" onClick={() => set({ dialog: "settings" })} className="ml-0.5" />
        </div>
      )}

      {platform.isTauri && (
        <div className="ml-2 flex h-full items-center">
          <button
            type="button"
            aria-label="Minimize"
            className="flex h-full w-10 items-center justify-center text-fg-muted hover:bg-white/[0.06] hover:text-fg"
            onClick={() => void platform.appWindow().then((w) => w.minimize())}
          >
            <Minus size={14} strokeWidth={1.5} />
          </button>
          <button
            type="button"
            aria-label="Maximize"
            className="flex h-full w-10 items-center justify-center text-fg-muted hover:bg-white/[0.06] hover:text-fg"
            onClick={() => void platform.appWindow().then((w) => w.toggleMaximize())}
          >
            {maximized ? <Copy size={11} strokeWidth={1.5} className="-scale-x-100" /> : <Square size={11} strokeWidth={1.5} />}
          </button>
          <button
            type="button"
            aria-label="Close"
            className="flex h-full w-11 items-center justify-center text-fg-muted hover:bg-[#c42b1c] hover:text-white"
            onClick={() => void platform.appWindow().then((w) => w.close())}
          >
            <X size={15} strokeWidth={1.5} />
          </button>
        </div>
      )}
    </header>
  );
}
