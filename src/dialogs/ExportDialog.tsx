import { useMemo, useState } from "react";
import { CircleAlert, FileCode2, FileImage, FolderOpen, Globe, FolderSearch } from "lucide-react";
import { generateSite } from "@/core/codegen/site";
import * as platform from "@/platform";
import { graphResultOf } from "@/store/derived";
import { set, useEditor } from "@/store/editor";
import { Button, Modal } from "@/ui/primitives";
import { toast } from "@/ui/toast";

const LAST_DIR_KEY = "modulo.lastExportDir";

function bytesOf(f: { text?: string; base64?: string }) {
  if (f.text !== undefined) return new Blob([f.text]).size;
  const b = f.base64 ?? "";
  const raw = b.slice(b.indexOf(",") + 1);
  return Math.floor((raw.length * 3) / 4);
}

const fmt = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(2)} MB`);

function slug(s: string) {
  return s.toLowerCase().replace(/[^\w]+/g, "-").replace(/^-|-$/g, "") || "site";
}

export function ExportDialog() {
  const project = useEditor((s) => s.project)!;
  const graph = graphResultOf(project);
  const bundle = useMemo(() => generateSite(project, graph, "export"), [project, graph]);
  const [dir, setDir] = useState<string>(() => {
    const last = localStorage.getItem(LAST_DIR_KEY);
    return last ? `${last}${last.includes("\\") ? "\\" : "/"}${slug(project.name)}` : "";
  });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<platform.ExportResult | null>(null);
  const errors = Object.keys(graph.errors).length;
  const total = bundle.files.reduce((n, f) => n + bytesOf(f), 0);
  const close = () => set({ dialog: null });

  const choose = async () => {
    const picked = await platform.pickDirectory("Choose a folder for the website");
    if (picked) {
      localStorage.setItem(LAST_DIR_KEY, picked);
      setDir(`${picked}${picked.includes("\\") ? "\\" : "/"}${slug(project.name)}`);
    }
  };

  const run = async () => {
    if (!platform.isTauri) {
      platform.browserDownload("index.html", generateSite(project, graph, "inline").html, "text/html");
      toast("Downloaded a single-file index.html (the desktop app exports the full folder)", "success");
      close();
      return;
    }
    if (!dir) return choose();
    setBusy(true);
    try {
      const res = await platform.exportSite(dir, bundle.files);
      setDone(res);
      toast(`Exported ${res.files} files to ${res.dir}`, "success");
    } catch (err) {
      toast(`Export failed: ${err instanceof Error ? err.message : String(err)}`, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Export website"
      onClose={close}
      width={500}
      footer={
        done ? (
          <>
            <Button icon={FolderSearch} onClick={() => void platform.revealPath(done.entry)}>
              Show in folder
            </Button>
            <Button icon={Globe} onClick={() => void platform.openPathExternal(done.entry)}>
              Open in browser
            </Button>
            <Button variant="primary" onClick={close}>
              Done
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={close}>
              Cancel
            </Button>
            <Button variant="primary" disabled={busy} onClick={() => void run()}>
              {busy ? "Exporting…" : platform.isTauri ? "Export" : "Download HTML"}
            </Button>
          </>
        )
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-[11.5px] leading-relaxed text-fg-muted">
          A standalone static website: plain HTML, one stylesheet{bundle.js ? ", a small interaction script" : ""} and your assets. It does not depend on Modulo and can be hosted anywhere.
        </p>

        {platform.isTauri && (
          <div className="flex flex-col gap-1.5">
            <span className="label">Destination folder</span>
            <div className="flex gap-1.5">
              <input
                className="field h-[26px] min-w-0 flex-1 font-mono text-[10.5px]"
                value={dir}
                placeholder="Choose a folder…"
                onChange={(e) => setDir(e.target.value)}
                onKeyDown={(e) => e.stopPropagation()}
              />
              <Button icon={FolderOpen} onClick={() => void choose()}>
                Browse
              </Button>
            </div>
            <span className="text-[10.5px] text-fg-faint">Existing files with the same names are replaced.</span>
          </div>
        )}

        <div className="overflow-hidden rounded-md border border-line">
          <div className="flex h-7 items-center justify-between border-b border-line bg-white/[0.02] px-2.5 text-[10.5px] text-fg-faint">
            <span>{bundle.files.length} files</span>
            <span className="tabular-nums">{fmt(total)}</span>
          </div>
          <div className="scroll-thin max-h-[180px] overflow-y-auto py-1">
            {bundle.files.map((f) => (
              <div key={f.path} className="flex h-[22px] items-center gap-2 px-2.5 text-[11px]">
                {f.base64 ? <FileImage size={12} className="text-fg-faint" /> : <FileCode2 size={12} className="text-fg-faint" />}
                <span className="flex-1 truncate font-mono text-[10.5px] text-fg/85">{f.path}</span>
                <span className="tabular-nums text-fg-faint">{fmt(bytesOf(f))}</span>
              </div>
            ))}
          </div>
        </div>

        {errors > 0 && (
          <div className="flex items-start gap-2 rounded-md bg-[#d8b25a]/10 px-2.5 py-2 text-[11px] text-[#d8b25a]">
            <CircleAlert size={13} className="mt-px shrink-0" />
            {errors} node{errors > 1 ? "s have" : " has"} problems and will be skipped. Check the node editor for red nodes.
          </div>
        )}
      </div>
    </Modal>
  );
}
