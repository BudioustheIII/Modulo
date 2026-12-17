import { Grid3x3, Magnet, Maximize, Minus, Monitor, Plus, Ruler, Smartphone, Tablet } from "lucide-react";
import type { Breakpoint } from "@/core/model/types";
import { set, setPrefs, useEditor } from "@/store/editor";
import { IconButton } from "@/ui/primitives";
import { cn } from "@/ui/cn";
import { requestFit, zoomBy, zoomTo } from "./viewport";

const BPS: { bp: Breakpoint; icon: typeof Monitor; label: string }[] = [
  { bp: "desktop", icon: Monitor, label: "Desktop" },
  { bp: "tablet", icon: Tablet, label: "Tablet" },
  { bp: "mobile", icon: Smartphone, label: "Mobile" },
];

export function CanvasToolbar() {
  const bp = useEditor((s) => s.breakpoint);
  const zoom = useEditor((s) => s.viewport.zoom);
  const prefs = useEditor((s) => s.prefs);
  const settings = useEditor((s) => s.project?.settings);
  if (!settings) return null;
  const widths = { desktop: settings.desktopWidth, tablet: settings.tabletWidth, mobile: settings.mobileWidth };

  return (
    <div className="glass absolute bottom-3 left-1/2 z-20 flex h-9 -translate-x-1/2 items-center gap-1 rounded-[9px] px-1.5">
      <div className="flex items-center gap-px">
        {BPS.map(({ bp: b, icon: Icon, label }) => (
          <button
            key={b}
            type="button"
            data-tip={`${label} · ${widths[b]}px${b !== "desktop" ? ` (≤ ${b === "tablet" ? settings.tabletMax : settings.mobileMax}px)` : ""}`}
            onClick={() => set({ breakpoint: b, hoverState: false })}
            className={cn(
              "flex h-[26px] items-center gap-1.5 rounded-md px-2 text-[11px] transition-colors",
              bp === b ? "bg-white/[0.1] text-fg" : "text-fg-muted hover:bg-white/[0.05] hover:text-fg",
            )}
          >
            <Icon size={13} strokeWidth={1.6} />
            {bp === b && <span className="tabular-nums">{widths[b]}</span>}
          </button>
        ))}
      </div>
      <div className="mx-1 h-4 w-px bg-line" />
      <IconButton icon={Minus} tip="Zoom out (Ctrl −)" size="sm" onClick={() => zoomBy(0.8)} />
      <button
        type="button"
        data-tip="Reset to 100% (Shift 0)"
        className="h-[22px] w-11 rounded text-center text-[11px] tabular-nums text-fg-muted hover:bg-white/[0.05] hover:text-fg"
        onClick={() => zoomTo(1)}
      >
        {Math.round(zoom * 100)}%
      </button>
      <IconButton icon={Plus} tip="Zoom in (Ctrl +)" size="sm" onClick={() => zoomBy(1.25)} />
      <IconButton icon={Maximize} tip="Zoom to fit (Shift 1)" size="sm" onClick={requestFit} />
      <div className="mx-1 h-4 w-px bg-line" />
      <IconButton icon={Magnet} tip="Snap to grid" size="sm" active={prefs.snapToGrid} onClick={() => setPrefs({ snapToGrid: !prefs.snapToGrid })} />
      <IconButton icon={Ruler} tip="Alignment guides" size="sm" active={prefs.guides} onClick={() => setPrefs({ guides: !prefs.guides })} />
      <IconButton icon={Grid3x3} tip="Show grid" size="sm" active={prefs.showGrid} onClick={() => setPrefs({ showGrid: !prefs.showGrid })} />
    </div>
  );
}
