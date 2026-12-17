import { File, MousePointerClick } from "lucide-react";
import { FONTS } from "@/core/codegen/style";
import * as A from "@/store/actions";
import { begin, commit, useEditor } from "@/store/editor";
import { ColorField, Field, NumberField, Section, SelectField, TextArea, TextField } from "@/ui/fields";
import { Button } from "@/ui/primitives";

const gesture = { onGestureStart: begin, onGestureEnd: commit };

export function SiteSettingsFields() {
  const s = useEditor((st) => st.project?.settings);
  if (!s) return null;
  return (
    <>
      <Field label="Title">
        <TextField value={s.title} placeholder="Page title" onChange={(v) => A.updateSettings({ title: v })} />
      </Field>
      <Field label="Description">
        <TextArea rows={2} value={s.description} placeholder="Meta description for search engines" onChange={(v) => A.updateSettings({ description: v })} />
      </Field>
      <Field label="Language">
        <TextField value={s.lang} placeholder="en" onChange={(v) => A.updateSettings({ lang: v.trim() || "en" })} />
      </Field>
      <Field label="Font">
        <SelectField value={s.fontFamily} options={FONTS.map((f) => ({ value: f.key, label: f.label }))} onChange={(v) => v && A.updateSettings({ fontFamily: v })} />
      </Field>
      <Field label="Background">
        <ColorField value={s.backgroundColor} allowClear={false} onChange={(v) => v && A.updateSettings({ backgroundColor: v })} {...gesture} />
      </Field>
      <Field label="Text color">
        <ColorField value={s.textColor} allowClear={false} onChange={(v) => v && A.updateSettings({ textColor: v })} {...gesture} />
      </Field>
    </>
  );
}

export function BreakpointFields() {
  const s = useEditor((st) => st.project?.settings);
  if (!s) return null;
  const num = (key: "desktopWidth" | "tabletWidth" | "mobileWidth" | "tabletMax" | "mobileMax" | "gridSize", min: number, max: number) => (
    <NumberField value={s[key]} min={min} max={max} unit="px" onChange={(v) => v !== undefined && A.updateSettings({ [key]: Math.round(v) })} {...gesture} />
  );
  return (
    <>
      <Field label="Desktop">{num("desktopWidth", 800, 3840)}</Field>
      <div className="grid grid-cols-[72px_1fr_1fr] items-center gap-2">
        <span className="label">Tablet</span>
        {num("tabletWidth", 480, 1600)}
        <div data-tip="Tablet styles apply at this width and below">{num("tabletMax", 480, 1600)}</div>
      </div>
      <div className="grid grid-cols-[72px_1fr_1fr] items-center gap-2">
        <span className="label">Mobile</span>
        {num("mobileWidth", 240, 900)}
        <div data-tip="Mobile styles apply at this width and below">{num("mobileMax", 240, 1200)}</div>
      </div>
      <div className="pl-[80px] text-[10.5px] text-fg-faint">Canvas width · media query max-width</div>
      <Field label="Grid size">{num("gridSize", 1, 128)}</Field>
    </>
  );
}

export function PageInspector() {
  const project = useEditor((s) => s.project);
  if (!project) return null;
  return (
    <>
      <div className="flex items-center gap-2 border-b border-line px-3 pb-2.5 pt-1">
        <div className="flex h-6 w-6 items-center justify-center rounded-md bg-white/[0.05]">
          <File size={13} strokeWidth={1.6} className="text-fg-muted" />
        </div>
        <span className="text-[12px] font-medium">Page</span>
        <span className="ml-auto text-[10.5px] text-fg-faint">No selection</span>
      </div>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
        <Section title="Site" id="page-site">
          <SiteSettingsFields />
        </Section>
        <Section title="Breakpoints" id="page-bps" defaultOpen={false}>
          <BreakpointFields />
        </Section>
        <Section title="Page element" id="page-root">
          <div className="text-[11px] leading-relaxed text-fg-faint">The page lays out sections top to bottom. Select it to change its layout, spacing or fill.</div>
          <Button icon={MousePointerClick} className="self-start" onClick={() => A.select([project.rootId])}>
            Select page
          </Button>
        </Section>
      </div>
    </>
  );
}
