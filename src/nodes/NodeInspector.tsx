import { Copy, Trash2 } from "lucide-react";
import { inputSockets } from "@/core/graph/evaluate";
import { nodeDef } from "@/core/graph/registry";
import { CATEGORY_META, SOCKET_COLORS, SOCKET_LABELS } from "@/core/graph/types";
import * as A from "@/store/actions";
import { graphResultOf } from "@/store/derived";
import { useEditor } from "@/store/editor";
import { Field, Section } from "@/ui/fields";
import { Button } from "@/ui/primitives";
import { NodeControl } from "./controls";

/** Right-panel inspector for a selected (non-reference) node. */
export function NodeInspector({ nodeId }: { nodeId: string }) {
  const project = useEditor((s) => s.project);
  const node = project?.graph.nodes.find((n) => n.id === nodeId);
  const def = node && nodeDef(node.type);
  if (!project || !node || !def) return null;
  const meta = CATEGORY_META[def.category];
  const inputs = inputSockets(def, node, project);
  const incoming = project.graph.edges.filter((e) => e.target === nodeId);
  const error = graphResultOf(project).errors[nodeId];
  const nameOf = (id: string) => {
    const n = project.graph.nodes.find((x) => x.id === id);
    if (!n) return "?";
    if (n.elementId) return project.elements[n.elementId]?.name ?? "missing";
    return nodeDef(n.type)?.label ?? n.type;
  };

  return (
    <>
      <div className="border-b border-line px-3 pb-2.5 pt-1">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: meta.color }} />
          <span className="text-[12px] font-medium">{def.label}</span>
          <span className="ml-auto text-[10.5px] text-fg-faint">{meta.label}</span>
        </div>
        <div className="mt-1.5 text-[11px] leading-relaxed text-fg-muted">{def.description}</div>
        {error && <div className="mt-2 rounded-md bg-danger/10 px-2 py-1.5 text-[11px] text-danger">{error}</div>}
      </div>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
        {inputs.length > 0 && (
          <Section title="Inputs" id="node-inputs">
            {inputs.map((s) => {
              const wires = incoming.filter((e) => e.targetHandle === s.id);
              return (
                <Field key={s.id} label={s.label}>
                  {wires.length ? (
                    <div className="flex flex-wrap gap-1">
                      {wires.map((w) => (
                        <span key={w.id} className="flex items-center gap-1 rounded bg-white/[0.05] px-1.5 py-0.5 text-[10.5px] text-fg-muted">
                          <span className="h-1.5 w-1.5 rounded-full" style={{ background: SOCKET_COLORS[s.type] }} />
                          {nameOf(w.source)}
                        </span>
                      ))}
                    </div>
                  ) : s.control ? (
                    <NodeControl control={s.control} value={node.values[s.id] ?? s.default} onChange={(v, t) => A.setNodeValue(nodeId, s.id, v, t)} />
                  ) : (
                    <span className="text-[10.5px] text-fg-faint">{SOCKET_LABELS[s.type]} · not connected</span>
                  )}
                </Field>
              );
            })}
          </Section>
        )}
        {def.params && def.params.length > 0 && (
          <Section title="Settings" id="node-params">
            {def.params.map((p) => (
              <Field key={p.id} label={p.label}>
                <NodeControl control={p.control} value={node.values[p.id] ?? p.default} onChange={(v, t) => A.setNodeValue(nodeId, p.id, v, t)} />
              </Field>
            ))}
          </Section>
        )}
        <Section title="Outputs" id="node-outputs">
          {def.outputs.map((o) => (
            <div key={o.id} className="flex items-center gap-2 text-[11px] text-fg-muted">
              <span className="h-2 w-2 rounded-full" style={{ background: SOCKET_COLORS[o.type] }} />
              {o.label}
              <span className="ml-auto text-fg-faint">{SOCKET_LABELS[o.type]}</span>
            </div>
          ))}
        </Section>
        <div className="flex gap-1.5 p-3">
          <Button icon={Copy} onClick={() => A.duplicateNodes([nodeId])}>
            Duplicate
          </Button>
          <Button icon={Trash2} variant="danger" onClick={() => A.removeNodes([nodeId])}>
            Delete
          </Button>
        </div>
      </div>
    </>
  );
}
