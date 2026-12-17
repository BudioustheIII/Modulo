import { useEffect } from "react";
import * as A from "@/store/actions";
import { get, redo, set, undo } from "@/store/editor";
import { openProjectDialog, saveProject, saveProjectAs } from "@/store/persistence";
import { requestFit, zoomBy, zoomTo } from "@/canvas/viewport";
import { useMenu } from "@/ui/primitives";
import { groupSelected, nudge, selectAllSiblings, selectParent, toggleVisibility, ungroupSelected } from "./commands";

function isTyping(): boolean {
  const a = document.activeElement as HTMLElement | null;
  return !!a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || a.isContentEditable);
}

/** Global keyboard shortcuts. Node-editor specific keys live in the node editor. */
export function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = get();
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (useMenu.getState().menu) return;

      // Global file commands work even while typing.
      if (mod && k === "s") {
        e.preventDefault();
        if (s.project) void (e.shiftKey ? saveProjectAs() : saveProject());
        return;
      }
      if (mod && k === "o") {
        e.preventDefault();
        void openProjectDialog();
        return;
      }
      if (mod && k === "n") {
        e.preventDefault();
        set({ dialog: "new" });
        return;
      }
      if (isTyping() || !s.project || s.dialog || s.previewOpen) return;

      if (mod && k === "z") {
        e.preventDefault();
        e.shiftKey ? redo() : undo();
        return;
      }
      if (mod && k === "y") {
        e.preventDefault();
        redo();
        return;
      }
      if (mod && k === "p") {
        e.preventDefault();
        set({ previewOpen: true });
        return;
      }
      if (mod && k === "e") {
        e.preventDefault();
        set({ dialog: "export" });
        return;
      }
      if (mod && (e.key === "1" || e.key === "2")) {
        e.preventDefault();
        set({ workspace: e.key === "1" ? "design" : "nodes" });
        return;
      }
      if (s.workspace !== "design") return;

      const sel = s.selection;
      if (mod && k === "c") return void (e.preventDefault(), A.copyElements());
      if (mod && k === "x") return void (e.preventDefault(), A.cutElements());
      if (mod && k === "v") return void (e.preventDefault(), A.pasteElements());
      if (mod && k === "d") return void (e.preventDefault(), A.duplicateElements());
      if (mod && k === "a") return void (e.preventDefault(), selectAllSiblings());
      if (mod && k === "g") return void (e.preventDefault(), e.shiftKey ? ungroupSelected() : groupSelected());
      if (mod && k === "h") return void (e.preventDefault(), toggleVisibility());
      if (mod && k === "l") return void (e.preventDefault(), sel.forEach((id) => A.toggleLocked(id)));
      if (mod && e.key === "]") return void (e.preventDefault(), sel[0] && A.reorder(sel[0], 1));
      if (mod && e.key === "[") return void (e.preventDefault(), sel[0] && A.reorder(sel[0], -1));
      if (mod && (e.key === "=" || e.key === "+")) return void (e.preventDefault(), zoomBy(1.25));
      if (mod && e.key === "-") return void (e.preventDefault(), zoomBy(0.8));
      if (mod && e.key === "0") return void (e.preventDefault(), zoomTo(1));
      if (e.shiftKey && e.code === "Digit1") return void (e.preventDefault(), requestFit());
      if (e.shiftKey && e.code === "Digit0") return void (e.preventDefault(), zoomTo(1));

      if (e.key === "Delete" || e.key === "Backspace") return void (e.preventDefault(), A.deleteElements());
      if (e.key === "Escape") return void (e.preventDefault(), sel.length ? selectParent() : null);
      if (e.key === "Enter" && sel.length === 1) {
        const el = s.project.elements[sel[0]];
        e.preventDefault();
        if (el && ["text", "heading", "button", "link"].includes(el.type)) set({ editingText: el.id });
        else if (el?.children.length) A.select([el.children[0]]);
        return;
      }
      if (e.key.startsWith("Arrow") && sel.length) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        nudge(dx, dy);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
