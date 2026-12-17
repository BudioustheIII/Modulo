import { useEffect, useState } from "react";
import { FilePlus2, FolderOpen, LifeBuoy, X } from "lucide-react";
import * as platform from "@/platform";
import { set } from "@/store/editor";
import { openProjectAt, openProjectDialog, recoverProject } from "@/store/persistence";
import { Kbd } from "@/ui/primitives";
import { LogoMark } from "./Logo";

function timeAgo(ms: number) {
  const s = (Date.now() - ms) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86400);
  return d === 1 ? "yesterday" : `${d} days ago`;
}

/** Start screen shown when no project is open. */
export function Launcher() {
  const [recent, setRecent] = useState<platform.RecentProject[]>([]);
  const [recovery, setRecovery] = useState<string | null>(null);

  useEffect(() => {
    void platform.listRecent().then(setRecent).catch(() => setRecent([]));
    void platform.readRecovery().then(setRecovery).catch(() => setRecovery(null));
  }, []);

  let recoveryName = "";
  try {
    recoveryName = recovery ? JSON.parse(recovery).project?.name ?? "Untitled" : "";
  } catch {
    recoveryName = "";
  }

  return (
    <div className="relative flex flex-1 items-center justify-center overflow-hidden">
      <div className="launcher-grid pointer-events-none absolute inset-0" />
      <div className="pointer-events-none absolute left-1/2 top-[38%] h-[520px] w-[820px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(125,149,255,0.07),transparent)]" />

      <div className="glass relative flex w-[760px] overflow-hidden rounded-[12px]">
        <div className="flex w-[300px] shrink-0 flex-col border-r border-line p-7">
          <div className="flex items-center gap-2.5 text-fg">
            <LogoMark size={22} />
            <span className="text-[15px] font-semibold tracking-[0.18em]">MODULO</span>
          </div>
          <p className="mt-3 text-[12px] leading-relaxed text-fg-muted">Create visually. Connect intelligently.</p>
          <div className="mt-8 flex flex-col gap-1">
            <button
              type="button"
              onClick={() => set({ dialog: "new" })}
              className="flex h-9 items-center gap-2.5 rounded-md bg-fg px-3 text-[12px] font-medium text-[#0b0b0b] hover:bg-white"
            >
              <FilePlus2 size={14} strokeWidth={1.8} />
              New project
              <span className="ml-auto font-mono text-[10px] opacity-50">Ctrl N</span>
            </button>
            <button
              type="button"
              onClick={() => void openProjectDialog()}
              className="flex h-9 items-center gap-2.5 rounded-md px-3 text-[12px] text-fg hover:bg-white/[0.06]"
            >
              <FolderOpen size={14} strokeWidth={1.6} className="text-fg-muted" />
              Open…
              <span className="ml-auto font-mono text-[10px] text-fg-faint">Ctrl O</span>
            </button>
            {recovery && recoveryName && (
              <div className="mt-3 flex items-center gap-2 rounded-md border border-[#d8b25a]/25 bg-[#d8b25a]/[0.07] py-2 pl-3 pr-1.5">
                <LifeBuoy size={14} className="shrink-0 text-[#d8b25a]" />
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => void recoverProject(recovery)}>
                  <div className="text-[11.5px] text-fg">Recover “{recoveryName}”</div>
                  <div className="text-[10.5px] text-fg-muted">Unsaved changes from the last session</div>
                </button>
                <button
                  type="button"
                  aria-label="Discard recovery"
                  className="flex h-6 w-6 items-center justify-center rounded text-fg-faint hover:bg-white/[0.06] hover:text-fg"
                  onClick={() => void platform.clearRecovery().then(() => setRecovery(null))}
                >
                  <X size={12} />
                </button>
              </div>
            )}
          </div>
          <div className="mt-auto pt-10 text-[10.5px] leading-relaxed text-fg-faint">
            <div className="flex items-center gap-1.5">
              <Kbd>Shift A</Kbd> add nodes · <Kbd>Ctrl P</Kbd> preview
            </div>
            <div className="mt-1">Version 0.1.0</div>
          </div>
        </div>

        <div className="flex min-h-[380px] flex-1 flex-col p-5">
          <div className="section-title px-2 pb-2">Recent projects</div>
          {recent.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-1 text-center">
              <div className="text-[12px] text-fg-muted">No recent projects</div>
              <div className="text-[11px] text-fg-faint">Projects you open or save appear here.</div>
            </div>
          ) : (
            <div className="scroll-thin flex flex-col gap-px overflow-y-auto">
              {recent.map((r) => (
                <div key={r.path} className="group flex items-center rounded-md hover:bg-white/[0.05]">
                  <button type="button" onClick={() => void openProjectAt(r.path)} className="flex min-w-0 flex-1 flex-col px-2 py-1.5 text-left">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[12px] text-fg">{r.name}</span>
                      <span className="shrink-0 text-[10.5px] text-fg-faint">{timeAgo(r.openedAt)}</span>
                    </div>
                    <span className="truncate font-mono text-[10px] text-fg-faint">{r.path}</span>
                  </button>
                  <button
                    type="button"
                    aria-label="Remove from list"
                    className="mr-1 flex h-6 w-6 items-center justify-center rounded text-fg-faint opacity-0 hover:bg-white/[0.06] hover:text-fg group-hover:opacity-100"
                    onClick={() => void platform.removeRecent(r.path).then(() => setRecent((l) => l.filter((x) => x.path !== r.path)))}
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
