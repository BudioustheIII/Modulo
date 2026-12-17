import { PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen } from "lucide-react";
import { Canvas } from "@/canvas/Canvas";
import { CanvasToolbar } from "@/canvas/CanvasToolbar";
import { LEFT_PANEL, RIGHT_PANEL } from "@/canvas/viewport";
import { NodeEditor } from "@/nodes/NodeEditor";
import { NodeInspector } from "@/nodes/NodeInspector";
import { NodeLibrary } from "@/nodes/NodeLibrary";
import { AssetsPanel } from "@/panels/AssetsPanel";
import { ElementsPanel } from "@/panels/ElementsPanel";
import { LayersPanel } from "@/panels/LayersPanel";
import { PropertiesPanel } from "@/panels/PropertiesPanel";
import { nodeDef } from "@/core/graph/registry";
import { set, useEditor, type LeftTab } from "@/store/editor";
import { IconButton } from "@/ui/primitives";
import { cn } from "@/ui/cn";

function Tabs<T extends string>({ value, tabs, onChange }: { value: T; tabs: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex items-center gap-0.5">
      {tabs.map((t) => (
        <button
          key={t.value}
          type="button"
          onClick={() => onChange(t.value)}
          className={cn(
            "h-[24px] rounded-md px-2 text-[11.5px] transition-colors",
            value === t.value ? "bg-white/[0.08] text-fg" : "text-fg-muted hover:text-fg",
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

function LeftPanel() {
  const workspace = useEditor((s) => s.workspace);
  const tab = useEditor((s) => s.leftTab);
  const designTabs: { value: LeftTab; label: string }[] = [
    { value: "elements", label: "Elements" },
    { value: "layers", label: "Layers" },
    { value: "assets", label: "Assets" },
  ];
  const nodeTabs: { value: LeftTab; label: string }[] = [
    { value: "elements", label: "Nodes" },
    { value: "layers", label: "Layers" },
  ];
  const effective = workspace === "nodes" && tab === "assets" ? "elements" : tab;
  return (
    <aside className="glass absolute bottom-2 left-2 top-2 z-20 flex flex-col rounded-[10px]" style={{ width: LEFT_PANEL - 8 }}>
      <div className="flex h-10 shrink-0 items-center justify-between pl-2 pr-1">
        <Tabs value={effective} tabs={workspace === "nodes" ? nodeTabs : designTabs} onChange={(v) => set({ leftTab: v })} />
        <IconButton icon={PanelLeftClose} size="sm" tip="Hide panel" onClick={() => set({ leftOpen: false })} />
      </div>
      {effective === "elements" && (workspace === "nodes" ? <NodeLibrary /> : <ElementsPanel />)}
      {effective === "layers" && <LayersPanel />}
      {effective === "assets" && <AssetsPanel />}
    </aside>
  );
}

function RightPanel() {
  const workspace = useEditor((s) => s.workspace);
  const nodeSel = useEditor((s) => s.nodeSelection);
  const selectedNode = useEditor((s) => (s.nodeSelection.length === 1 ? s.project?.graph.nodes.find((n) => n.id === s.nodeSelection[0]) : undefined));
  const showNode = workspace === "nodes" && selectedNode && !nodeDef(selectedNode.type)?.reference;
  return (
    <aside className="glass absolute bottom-2 right-2 top-2 z-20 flex flex-col rounded-[10px]" style={{ width: RIGHT_PANEL - 8 }}>
      <div className="flex h-10 shrink-0 items-center justify-between pl-3 pr-1">
        <span className="text-[11.5px] text-fg">{showNode ? "Node" : "Properties"}</span>
        <IconButton icon={PanelRightClose} size="sm" tip="Hide panel" onClick={() => set({ rightOpen: false })} />
      </div>
      {showNode ? <NodeInspector nodeId={nodeSel[0]} /> : <PropertiesPanel />}
    </aside>
  );
}

export function Workspace() {
  const workspace = useEditor((s) => s.workspace);
  const leftOpen = useEditor((s) => s.leftOpen);
  const rightOpen = useEditor((s) => s.rightOpen);
  return (
    <main className="relative min-h-0 flex-1 overflow-hidden">
      {workspace === "design" ? (
        <>
          <Canvas />
          <CanvasToolbar />
        </>
      ) : (
        <NodeEditor />
      )}
      {leftOpen ? (
        <LeftPanel />
      ) : (
        <div className="glass absolute left-2 top-2 z-20 rounded-md">
          <IconButton icon={PanelLeftOpen} tip="Show panel" onClick={() => set({ leftOpen: true })} />
        </div>
      )}
      {rightOpen ? (
        <RightPanel />
      ) : (
        <div className="glass absolute right-2 top-2 z-20 rounded-md">
          <IconButton icon={PanelRightOpen} tip="Show panel" onClick={() => set({ rightOpen: true })} />
        </div>
      )}
    </main>
  );
}
