import { useEffect } from "react";
import * as platform from "@/platform";
import { get, isDirty, set, useEditor } from "@/store/editor";
import { newProject, openProjectAt, startPersistenceLoop } from "@/store/persistence";
import { MenuHost, Toaster, TooltipHost } from "@/ui/primitives";
import { TopBar } from "@/shell/TopBar";
import { Launcher } from "@/shell/Launcher";
import { Workspace } from "@/shell/Workspace";
import { useShortcuts } from "@/shell/shortcuts";
import { PreviewOverlay } from "@/preview/PreviewOverlay";
import { ExportDialog } from "@/dialogs/ExportDialog";
import { SettingsDialog } from "@/dialogs/SettingsDialog";
import { NewProjectDialog } from "@/dialogs/NewProjectDialog";
import { FONTS } from "@/core/codegen/style";

/** Loads Google fonts used by the site so the canvas matches the export (when online). */
function useSiteFonts() {
  useEffect(() => {
    const families = FONTS.filter((f) => f.google && f.key !== "inter" && f.key !== "mono").map((f) => `family=${f.google}`);
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = `https://fonts.googleapis.com/css2?${families.join("&")}&display=swap`;
    document.head.appendChild(link);
    return () => link.remove();
  }, []);
}

function useCloseGuard() {
  useEffect(() => {
    if (!platform.isTauri) {
      const before = (e: BeforeUnloadEvent) => {
        if (isDirty()) e.preventDefault();
      };
      window.addEventListener("beforeunload", before);
      return () => window.removeEventListener("beforeunload", before);
    }
    let unlisten: (() => void) | undefined;
    void platform.appWindow().then(async (w) => {
      unlisten = await w.onCloseRequested(async (event) => {
        if (!isDirty()) {
          await platform.clearRecovery().catch(() => {});
          return;
        }
        event.preventDefault();
        const ok = await platform.confirmDialog(`“${get().project?.name}” has unsaved changes. Quit without saving?`, "Unsaved changes", "Quit");
        if (ok) {
          await platform.clearRecovery().catch(() => {});
          await w.destroy();
        }
      });
    });
    return () => unlisten?.();
  }, []);
}

export function App() {
  const hasProject = useEditor((s) => !!s.project);
  const previewOpen = useEditor((s) => s.previewOpen);
  const dialog = useEditor((s) => s.dialog);
  const projectName = useEditor((s) => s.project?.name);

  useShortcuts();
  useCloseGuard();
  useSiteFonts();
  useEffect(() => startPersistenceLoop(), []);
  useEffect(() => {
    void platform.startupFile().then((f) => {
      if (f) void openProjectAt(f);
    });
    // Development hook for screenshots/tests: ?demo=starter&ws=nodes&bp=mobile&preview=1&select=Hero
    if (import.meta.env.DEV) {
      const q = new URLSearchParams(location.search);
      if (q.get("demo")) {
        void newProject("Northwind", q.get("demo") === "blank" ? "blank" : "starter").then(() => {
          const p = get().project!;
          const sel = q.get("select");
          const el = sel ? Object.values(p.elements).find((e) => e.name === sel) : undefined;
          set({
            workspace: q.get("ws") === "nodes" ? "nodes" : "design",
            breakpoint: (q.get("bp") as "desktop" | "tablet" | "mobile") ?? "desktop",
            previewOpen: q.get("preview") === "1",
            selection: el ? [el.id] : [],
            leftTab: (q.get("tab") as "elements" | "layers" | "assets") ?? "elements",
          });
        });
      }
    }
  }, []);
  useEffect(() => {
    document.title = projectName ? `${projectName} — Modulo` : "Modulo";
  }, [projectName]);

  return (
    <div className="flex h-full flex-col bg-app" onContextMenu={(e) => e.preventDefault()}>
      <TopBar />
      {hasProject ? <Workspace /> : <Launcher />}
      {previewOpen && hasProject && <PreviewOverlay />}
      {dialog === "export" && hasProject && <ExportDialog />}
      {dialog === "settings" && <SettingsDialog />}
      {dialog === "new" && <NewProjectDialog />}
      <MenuHost />
      <TooltipHost />
      <Toaster />
    </div>
  );
}
