import { memo, useEffect } from "react";
import { Handle, Position, useUpdateNodeInternals, type NodeProps } from "@xyflow/react";
import { CircleAlert } from "lucide-react";
import { inputSockets } from "@/core/graph/evaluate";
import { nodeDef } from "@/core/graph/registry";
import { CATEGORY_META, SOCKET_COLORS, type SocketDef } from "@/core/graph/types";
import { isContainerType } from "@/core/model/types";
import * as A from "@/store/actions";
import { graphResultOf } from "@/store/derived";
import { useEditor } from "@/store/editor";
import { SelectField } from "@/ui/fields";
import { cn } from "@/ui/cn";
import { ELEMENT_ICONS } from "@/panels/icons";
import { NodeControl } from "./controls";

function handleClass(s: SocketDef) {
  return cn(s.multi && "multi", s.type === "trigger" && "trigger");
}

function SocketRow({ nodeId, socket, connected, value }: { nodeId: string; socket: SocketDef; connected: boolean; value: unknown }) {
  const color = SOCKET_COLORS[socket.type];
  const showControl = socket.control && !connected;
  const inline = socket.control && (socket.control.kind === "toggle");
  return (
    <div className={cn("relative px-2.5", showControl && !inline ? "py-1" : "flex h-[22px] items-center")}>
      <Handle
        type="target"
        position={Position.Left}
        id={socket.id}
        className={handleClass(socket)}
        style={{ background: color, left: -1 }}
        title={`${socket.label} · ${socket.type}${socket.multi ? " (multiple)" : ""}`}
      />
      {showControl && !inline ? (
        <div className="flex flex-col gap-0.5">
          <span className="text-[10.5px] text-fg-muted">{socket.label}</span>
          <div className="nodrag nowheel">
            <NodeControl control={socket.control!} value={value} onChange={(v, t) => A.setNodeValue(nodeId, socket.id, v, t)} />
          </div>
        </div>
      ) : (
        <div className="flex w-full items-center justify-between gap-2">
          <span className="truncate text-[11px] text-fg/85">{socket.label}</span>
          {showControl && inline && (
            <div className="nodrag">
              <NodeControl control={socket.control!} value={value} onChange={(v) => A.setNodeValue(nodeId, socket.id, v)} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export const GraphNodeView = memo(function GraphNodeView({ id, selected }: NodeProps) {
  const node = useEditor((s) => s.project?.graph.nodes.find((n) => n.id === id));
  const project = useEditor((s) => s.project);
  const connectedKey = useEditor((s) =>
    (s.project?.graph.edges ?? [])
      .filter((e) => e.target === id)
      .map((e) => e.targetHandle)
      .join("|"),
  );
  const error = useEditor((s) => (s.project ? graphResultOf(s.project).errors[id] : undefined));
  const updateInternals = useUpdateNodeInternals();
  const def = node ? nodeDef(node.type) : undefined;
  const el = node?.elementId ? project?.elements[node.elementId] : undefined;
  const inputs = node && def && project ? inputSockets(def, node, project) : [];
  const inputKey = inputs.map((i) => i.id).join(",");

  useEffect(() => {
    updateInternals(id);
  }, [id, inputKey, updateInternals]);

  if (!node || !def || !project) return null;
  const connected = new Set(connectedKey.split("|").filter(Boolean));
  if (def.type === "container" && el && el.children.length) connected.add("children");
  const meta = CATEGORY_META[def.category];
  const Icon = el ? ELEMENT_ICONS[el.type] : null;

  const candidates = Object.values(project.elements).filter(
    (e) => e.id !== project.rootId && (def.type === "container" ? isContainerType(e.type) : !isContainerType(e.type)),
  );

  return (
    <div
      className={cn(
        "rounded-[7px] border bg-[rgb(24,24,24)]/95 text-fg shadow-[0_8px_28px_rgba(0,0,0,0.45)] backdrop-blur-md",
        selected ? "border-white/45" : error ? "border-danger/60" : "border-white/[0.09]",
      )}
      style={{ width: def.width ?? 188 }}
    >
      <div
        className="flex h-[26px] items-center gap-1.5 rounded-t-[6px] border-b border-black/30 px-2.5"
        style={{ background: `color-mix(in srgb, ${meta.color} 38%, rgb(26,26,26))` }}
      >
        {Icon && <Icon size={12} strokeWidth={1.7} className="shrink-0 text-white/80" />}
        <span className="min-w-0 flex-1 truncate text-[11.5px] font-medium text-white/95">
          {def.reference && el ? el.name : def.label}
        </span>
        {error && (
          <span data-tip={error} className="text-danger">
            <CircleAlert size={12} />
          </span>
        )}
      </div>

      <div className="flex flex-col py-1.5">
        {def.reference && (
          <div className="nodrag nowheel px-2.5 pb-1.5">
            <SelectField
              value={node.elementId ?? ""}
              placeholder={def.type === "container" ? "Choose container…" : "Choose element…"}
              options={candidates.map((e) => ({ value: e.id, label: e.name }))}
              onChange={(v) => A.setNodeElement(id, v)}
            />
          </div>
        )}

        {def.outputs.map((o) => (
          <div key={o.id} className="relative flex h-[22px] items-center justify-end px-2.5">
            <span className="text-[11px] text-fg/85">{o.label}</span>
            <Handle
              type="source"
              position={Position.Right}
              id={o.id}
              className={handleClass(o)}
              style={{ background: SOCKET_COLORS[o.type], right: -1 }}
              title={`${o.label} · ${o.type}`}
            />
          </div>
        ))}

        {inputs.map((s) => (
          <SocketRow key={s.id} nodeId={id} socket={s} connected={connected.has(s.id)} value={node.values[s.id] ?? s.default} />
        ))}

        {def.params?.map((p) => (
          <div key={p.id} className={cn("px-2.5", p.control.kind === "toggle" ? "flex h-[24px] items-center justify-between" : "flex flex-col gap-0.5 py-1")}>
            <span className="text-[10.5px] text-fg-muted">{p.label}</span>
            <div className="nodrag nowheel">
              <NodeControl control={p.control} value={node.values[p.id] ?? p.default} onChange={(v, t) => A.setNodeValue(id, p.id, v, t)} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
});
