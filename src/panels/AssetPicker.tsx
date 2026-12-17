import { useRef } from "react";
import { Upload } from "lucide-react";
import { importAssets } from "@/store/actions";
import { useEditor } from "@/store/editor";
import { SelectField, TextField } from "@/ui/fields";
import { IconButton } from "@/ui/primitives";

/** Chooses a source: a project asset (asset:<id>) or an external URL. */
export function AssetPicker({
  value,
  onChange,
  accept = "image",
}: {
  value: string | undefined;
  onChange: (v: string | undefined) => void;
  accept?: "image" | "video" | "audio";
}) {
  const assets = useEditor((s) => s.project?.assets ?? {});
  const input = useRef<HTMLInputElement>(null);
  const list = Object.values(assets).filter((a) => a.mime.startsWith(`${accept}/`));
  const isAsset = value?.startsWith("asset:");
  const isData = value?.startsWith("data:");
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1">
        <SelectField
          className="flex-1"
          value={isAsset ? value : ""}
          placeholder={isAsset ? "Missing asset" : value ? (isData ? "Placeholder" : "External URL") : "None"}
          options={list.map((a) => ({ value: `asset:${a.id}`, label: a.name }))}
          onChange={(v) => onChange(v)}
        />
        <IconButton icon={Upload} size="sm" tip={`Import ${accept}`} onClick={() => input.current?.click()} />
        <input
          ref={input}
          type="file"
          accept={`${accept}/*`}
          className="hidden"
          onChange={async (e) => {
            if (!e.target.files?.length) return;
            const ids = await importAssets(e.target.files);
            if (ids[0]) onChange(`asset:${ids[0]}`);
            e.target.value = "";
          }}
        />
      </div>
      {!isAsset && (
        <TextField value={isData ? "" : value} placeholder="https://…" onChange={(v) => onChange(v.trim() || undefined)} />
      )}
    </div>
  );
}
