import { useState } from "react";
import { LayoutTemplate, Square } from "lucide-react";
import { set } from "@/store/editor";
import { newProject } from "@/store/persistence";
import { Button, Modal } from "@/ui/primitives";
import { cn } from "@/ui/cn";

const TEMPLATES = [
  { id: "blank" as const, icon: Square, title: "Blank", body: "An empty page." },
  { id: "starter" as const, icon: LayoutTemplate, title: "Starter landing page", body: "A responsive page with a node-driven menu, hero and features." },
];

export function NewProjectDialog() {
  const [name, setName] = useState("Untitled site");
  const [template, setTemplate] = useState<"blank" | "starter">("starter");
  const create = () => void newProject(name.trim() || "Untitled site", template);
  return (
    <Modal
      title="New project"
      onClose={() => set({ dialog: null })}
      width={460}
      footer={
        <>
          <Button variant="ghost" onClick={() => set({ dialog: null })}>
            Cancel
          </Button>
          <Button variant="primary" onClick={create}>
            Create
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5">
          <span className="label">Name</span>
          <input
            autoFocus
            className="field h-[28px] text-[12px]"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onFocus={(e) => e.target.select()}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter") create();
            }}
          />
        </label>
        <div className="flex flex-col gap-1.5">
          <span className="label">Start from</span>
          <div className="grid grid-cols-2 gap-2">
            {TEMPLATES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTemplate(t.id)}
                onDoubleClick={create}
                className={cn(
                  "flex flex-col items-start gap-2 rounded-md border p-3 text-left transition-colors",
                  template === t.id ? "border-accent/70 bg-accent-soft" : "border-line hover:bg-white/[0.03]",
                )}
              >
                <t.icon size={15} strokeWidth={1.5} className={template === t.id ? "text-accent" : "text-fg-muted"} />
                <span className="text-[12px] font-medium">{t.title}</span>
                <span className="text-[11px] leading-snug text-fg-muted">{t.body}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}
