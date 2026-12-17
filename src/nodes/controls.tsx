import type { Control } from "@/core/graph/types";
import { ColorField, NumberField, SelectField, TextArea, TextField, Toggle } from "@/ui/fields";
import { begin, commit } from "@/store/editor";
import { AssetPicker } from "@/panels/AssetPicker";

/** Editor for an inline socket value or node parameter. */
export function NodeControl({ control, value, onChange }: { control: Control; value: unknown; onChange: (v: unknown, transient?: boolean) => void }) {
  switch (control.kind) {
    case "number":
      return (
        <NumberField
          value={typeof value === "number" ? value : value === undefined || value === "" ? undefined : Number(value)}
          min={control.min}
          max={control.max}
          step={control.step}
          unit={control.unit}
          placeholder={control.placeholder ?? "—"}
          onChange={(v, t) => onChange(v, t)}
          onGestureStart={begin}
          onGestureEnd={commit}
        />
      );
    case "text":
      return <TextField value={value === undefined ? "" : String(value)} placeholder={control.placeholder} onChange={(v) => onChange(v === "" ? undefined : v)} />;
    case "textarea":
      return <TextArea rows={3} value={value === undefined ? "" : String(value)} placeholder={control.placeholder} onChange={(v) => onChange(v)} />;
    case "color":
      return <ColorField value={value ? String(value) : undefined} onChange={(v, t) => onChange(v, t)} onGestureStart={begin} onGestureEnd={commit} />;
    case "select":
      return (
        <SelectField
          value={value === undefined ? "" : String(value)}
          options={control.options.filter((o) => o.value !== "")}
          placeholder={control.options.some((o) => o.value === "") ? "—" : undefined}
          onChange={(v) => onChange(v ?? "")}
        />
      );
    case "toggle":
      return <Toggle value={!!value} onChange={(v) => onChange(v)} />;
    case "image":
      return <AssetPicker value={value ? String(value) : undefined} onChange={(v) => onChange(v)} />;
  }
}
