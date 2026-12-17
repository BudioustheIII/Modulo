import { useRef, useState } from "react";
import { AudioLines, Film, ImagePlus, Pencil, Plus, Trash2, Upload } from "lucide-react";
import * as A from "@/store/actions";
import { get, useEditor } from "@/store/editor";
import { Button, openMenu } from "@/ui/primitives";
import { cn } from "@/ui/cn";

function formatSize(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function AssetsPanel() {
  const assets = useEditor((s) => s.project?.assets ?? {});
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const list = Object.values(assets);

  const insert = (id: string) => {
    const a = get().project?.assets[id];
    if (!a) return;
    const kind = a.mime.startsWith("video/") ? "video" : a.mime.startsWith("audio/") ? "audio" : "image";
    A.addElement(kind, { props: { src: `asset:${id}`, alt: kind === "image" ? a.name.replace(/\.[^.]+$/, "") : undefined } });
  };

  return (
    <div
      className={cn("flex min-h-0 flex-1 flex-col", over && "bg-accent-soft/40")}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (e.dataTransfer.files.length) void A.importAssets(e.dataTransfer.files);
      }}
    >
      <div className="flex items-center justify-between px-3 pb-2">
        <span className="section-title">Assets</span>
        <Button variant="ghost" icon={Upload} className="h-[22px] px-1.5" onClick={() => input.current?.click()}>
          Import
        </Button>
        <input
          ref={input}
          type="file"
          multiple
          accept="image/*,video/*,audio/*"
          className="hidden"
          onChange={(e) => {
            if (e.target.files) void A.importAssets(e.target.files);
            e.target.value = "";
          }}
        />
      </div>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {list.length === 0 ? (
          <button
            type="button"
            onClick={() => input.current?.click()}
            className="flex w-full flex-col items-center gap-2 rounded-md border border-dashed border-line-strong px-4 py-8 text-center text-[11px] text-fg-muted hover:bg-white/[0.03]"
          >
            <ImagePlus size={18} strokeWidth={1.4} />
            Drop images, video or audio here.
            <span className="text-fg-faint">Assets are stored inside the project file.</span>
          </button>
        ) : (
          <div className="grid grid-cols-2 gap-1.5">
            {list.map((a) => (
              <div
                key={a.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData("application/x-modulo-asset", a.id);
                  e.dataTransfer.effectAllowed = "copy";
                }}
                onDoubleClick={() => insert(a.id)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  openMenu(e.clientX, e.clientY, [
                    { label: "Insert on canvas", icon: Plus, onSelect: () => insert(a.id) },
                    { label: "Rename", icon: Pencil, onSelect: () => setRenaming(a.id) },
                    { separator: true },
                    { label: "Delete asset", icon: Trash2, danger: true, onSelect: () => A.removeAsset(a.id) },
                  ]);
                }}
                className="group overflow-hidden rounded-md border border-line bg-white/[0.02] hover:border-line-strong"
                data-tip={`${a.name} · ${formatSize(a.size)} — drag onto the canvas`}
              >
                <div className="flex aspect-[4/3] items-center justify-center bg-[repeating-conic-gradient(#1a1a1a_0_25%,#141414_0_50%)] bg-[length:12px_12px]">
                  {a.mime.startsWith("image/") ? (
                    <img src={a.data} alt="" className="h-full w-full object-contain" draggable={false} />
                  ) : a.mime.startsWith("video/") ? (
                    <Film size={20} strokeWidth={1.3} className="text-fg-muted" />
                  ) : (
                    <AudioLines size={20} strokeWidth={1.3} className="text-fg-muted" />
                  )}
                </div>
                <div className="px-1.5 py-1">
                  {renaming === a.id ? (
                    <input
                      autoFocus
                      defaultValue={a.name}
                      className="field h-[18px] w-full px-1"
                      onBlur={(e) => {
                        A.renameAsset(a.id, e.target.value);
                        setRenaming(null);
                      }}
                      onKeyDown={(e) => {
                        e.stopPropagation();
                        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                      }}
                    />
                  ) : (
                    <div className="truncate text-[10.5px] text-fg/85">{a.name}</div>
                  )}
                  <div className="text-[10px] text-fg-faint">{formatSize(a.size)}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
