/**
 * Live preview: renders the generated site (real HTML/CSS/JS, interactions
 * included) in an isolated iframe at desktop, tablet or mobile size.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ExternalLink, EyeOff, Monitor, RotateCw, Smartphone, Tablet, X } from "lucide-react";
import { generateSite } from "@/core/codegen/site";
import type { Breakpoint } from "@/core/model/types";
import { openInBrowser } from "@/platform";
import { graphResultOf } from "@/store/derived";
import { get, set, useEditor } from "@/store/editor";
import { IconButton } from "@/ui/primitives";
import { cn } from "@/ui/cn";
import { toast } from "@/ui/toast";

const HEIGHTS: Record<Breakpoint, number | null> = { desktop: null, tablet: 1024, mobile: 844 };

function useGeneratedHtml(): string {
  const project = useEditor((s) => s.project);
  const [html, setHtml] = useState(() => (project ? generateSite(project, graphResultOf(project), "inline").html : ""));
  useEffect(() => {
    if (!project) return;
    const t = setTimeout(() => {
      const next = generateSite(project, graphResultOf(project), "inline").html;
      setHtml((prev) => (prev === next ? prev : next));
    }, 180);
    return () => clearTimeout(t);
  }, [project]);
  return html;
}

export function PreviewOverlay() {
  const settings = useEditor((s) => s.project?.settings);
  const [device, setDevice] = useState<Breakpoint>(() => get().breakpoint);
  const [chrome, setChrome] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const html = useGeneratedHtml();
  const stage = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });

  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (!chrome) setChrome(true);
        else set({ previewOpen: false });
      }
      if (e.key.toLowerCase() === "h" && !e.ctrlKey && !e.metaKey) setChrome((c) => !c);
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [chrome]);

  if (!settings) return null;
  const width = device === "desktop" ? Math.max(settings.desktopWidth, size.w) : device === "tablet" ? settings.tabletWidth : settings.mobileWidth;
  const framed = device !== "desktop";
  const pad = framed ? 48 : 0;
  const naturalH = HEIGHTS[device] ?? size.h;
  const scale = Math.min(1, (size.w - pad) / width, framed ? (size.h - pad) / (naturalH ?? 1) : 1);
  const h = framed ? naturalH! : size.h / scale;

  return (
    <div className="fixed inset-0 z-[700] flex flex-col bg-app">
      {chrome && (
        <div className="flex h-10 shrink-0 items-center gap-2 border-b border-line bg-[rgb(12,12,12)] px-3">
          <span className="text-[12px] font-medium">Preview</span>
          <span className="text-[11px] text-fg-faint">Live · interactions enabled</span>
          <div className="flex flex-1 justify-center">
            <div className="flex h-[26px] items-center gap-px rounded-md bg-white/[0.04] p-[2px]">
              {([
                ["desktop", Monitor],
                ["tablet", Tablet],
                ["mobile", Smartphone],
              ] as const).map(([d, Icon]) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDevice(d)}
                  className={cn("flex h-full items-center gap-1.5 rounded-[5px] px-2.5 text-[11px] capitalize", device === d ? "bg-white/[0.1] text-fg" : "text-fg-muted hover:text-fg")}
                >
                  <Icon size={12} strokeWidth={1.6} />
                  {d}
                </button>
              ))}
            </div>
          </div>
          <span className="w-[70px] text-right text-[11px] tabular-nums text-fg-faint">
            {Math.round(width)}px{scale < 0.999 ? ` · ${Math.round(scale * 100)}%` : ""}
          </span>
          <IconButton icon={RotateCw} tip="Reload" onClick={() => setReloadKey((k) => k + 1)} />
          <IconButton
            icon={ExternalLink}
            tip="Open in browser"
            onClick={() => void openInBrowser(html).catch((e) => toast(`Could not open browser: ${e}`, "error"))}
          />
          <IconButton icon={EyeOff} tip="Hide controls (H)" onClick={() => setChrome(false)} />
          <IconButton icon={X} tip="Close preview (Esc)" onClick={() => set({ previewOpen: false })} />
        </div>
      )}
      <div ref={stage} className={cn("relative min-h-0 flex-1 overflow-hidden", framed && "dot-grid bg-[length:22px_22px]")}>
        {size.w > 0 && (
          <div
            className={cn("absolute left-1/2 top-1/2 overflow-hidden bg-white", framed && "rounded-[14px] shadow-[0_0_0_1px_rgba(255,255,255,0.08),0_30px_90px_rgba(0,0,0,0.6)]")}
            style={{ width, height: h, transform: `translate(-50%, -50%) scale(${scale})` }}
          >
            <iframe key={reloadKey} title="Site preview" srcDoc={html} className="h-full w-full border-0" sandbox="allow-scripts allow-popups allow-same-origin allow-forms" />
          </div>
        )}
        {!chrome && (
          <button
            type="button"
            className="glass absolute right-3 top-3 rounded-md px-2 py-1 text-[11px] text-fg-muted opacity-0 transition-opacity hover:opacity-100"
            onClick={() => setChrome(true)}
          >
            Show controls (Esc)
          </button>
        )}
      </div>
    </div>
  );
}
