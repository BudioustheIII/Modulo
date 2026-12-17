import { useState } from "react";
import { set, setPrefs, useEditor } from "@/store/editor";
import { BreakpointFields, SiteSettingsFields } from "@/panels/PageInspector";
import { Field, NumberField, Segmented, TextField, Toggle } from "@/ui/fields";
import { Modal } from "@/ui/primitives";
import * as A from "@/store/actions";

export function SettingsDialog() {
  const hasProject = useEditor((s) => !!s.project);
  const name = useEditor((s) => s.project?.name);
  const prefs = useEditor((s) => s.prefs);
  const path = useEditor((s) => s.filePath);
  const [tab, setTab] = useState<"project" | "editor">(hasProject ? "project" : "editor");

  return (
    <Modal title="Settings" onClose={() => set({ dialog: null })} width={480}>
      <Segmented
        className="mb-4"
        value={tab}
        options={[
          { value: "project", label: "Project" },
          { value: "editor", label: "Editor" },
        ]}
        onChange={(v) => setTab(v)}
      />
      {tab === "project" && hasProject && (
        <div className="flex flex-col gap-1.5">
          <Field label="Name">
            <TextField value={name} onChange={(v) => A.renameProject(v)} />
          </Field>
          <Field label="File">
            <span className="block truncate font-mono text-[10.5px] text-fg-faint">{path ?? "Not saved yet"}</span>
          </Field>
          <div className="section-title mt-3 pb-1">Site</div>
          <SiteSettingsFields />
          <div className="section-title mt-3 pb-1">Breakpoints &amp; grid</div>
          <BreakpointFields />
        </div>
      )}
      {tab === "project" && !hasProject && <div className="text-[11.5px] text-fg-muted">Open a project to edit its settings.</div>}
      {tab === "editor" && (
        <div className="flex flex-col gap-1.5">
          <div className="section-title pb-1">Saving</div>
          <Field label="Autosave">
            <Toggle value={prefs.autosave} onChange={(v) => setPrefs({ autosave: v })} />
          </Field>
          <Field label="Interval">
            <NumberField value={prefs.autosaveSeconds} min={10} max={600} unit="sec" onChange={(v) => v && setPrefs({ autosaveSeconds: Math.round(v) })} />
          </Field>
          <p className="pl-[80px] text-[10.5px] leading-relaxed text-fg-faint">
            Saved projects are written to their file automatically. Unsaved changes are also kept in a recovery copy in case the app closes unexpectedly.
          </p>
          <div className="section-title mt-3 pb-1">Canvas</div>
          <Field label="Show grid">
            <Toggle value={prefs.showGrid} onChange={(v) => setPrefs({ showGrid: v })} />
          </Field>
          <Field label="Snap to grid">
            <Toggle value={prefs.snapToGrid} onChange={(v) => setPrefs({ snapToGrid: v })} />
          </Field>
          <Field label="Guides">
            <Toggle value={prefs.guides} onChange={(v) => setPrefs({ guides: v })} />
          </Field>
          <p className="pl-[80px] text-[10.5px] leading-relaxed text-fg-faint">Hold Alt while dragging to temporarily disable snapping.</p>
        </div>
      )}
    </Modal>
  );
}
