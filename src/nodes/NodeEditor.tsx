/**
 * Node workspace. The graph lives in the project (shared with the canvas);
 * React Flow is only the view. Container "Children" wires are derived from the
 * element tree, so connecting them actually re-parents elements.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  BackgroundVariant,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  applyNodeChanges,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeChange,
  type EdgeChange,
  type IsValidConnection,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Maximize, Plus } from "lucide-react";
import { nodeDef, referenceTypeFor } from "@/core/graph/registry";
import { SOCKET_COLORS, CATEGORY_META } from "@/core/graph/types";
import { validateConnection } from "@/core/graph/validate";
import * as A from "@/store/actions";
import { begin, commit, get, set, useEditor } from "@/store/editor";
import { Button, IconButton } from "@/ui/primitives";
import { GraphNodeView } from "./GraphNodeView";
import { AddMenu } from "./AddMenu";
import { CATALOG, runEntry, type CatalogEntry } from "./catalog";

const nodeTypes = { modulo: GraphNodeView };

function useFlowEdges(): Edge[] {
  const project = useEditor((s) => s.project);
  return useMemo(() => {
    if (!project) return [];
    const { nodes, edges } = project.graph;
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const out: Edge[] = edges
      .filter((e) => byId.has(e.source) && byId.has(e.target))
      .map((e) => {
        const src = byId.get(e.source)!;
        const type = nodeDef(src.type)?.outputs.find((o) => o.id === e.sourceHandle)?.type ?? "text";
        return { id: e.id, source: e.source, sourceHandle: e.sourceHandle, target: e.target, targetHandle: e.targetHandle, style: { stroke: SOCKET_COLORS[type] } };
      });
    // Structural wires: a container node is wired to the canonical node of each child element.
    const canonical = new Map<string, string>();
    for (const n of nodes) if (n.elementId && !canonical.has(n.elementId)) canonical.set(n.elementId, n.id);
    for (const n of nodes) {
      if (n.type !== "container" || !n.elementId) continue;
      const el = project.elements[n.elementId];
      for (const childId of el?.children ?? []) {
        const childNode = canonical.get(childId);
        if (!childNode || childNode === n.id) continue;
        out.push({
          id: `${A.STRUCT_PREFIX}${n.id}:${childId}`,
          source: childNode,
          sourceHandle: "element",
          target: n.id,
          targetHandle: "children",
          style: { stroke: SOCKET_COLORS.element, strokeDasharray: "5 4" },
        });
      }
    }
    return out;
  }, [project]);
}

function Editor() {
  const graphNodes = useEditor((s) => s.project?.graph.nodes);
  const nodeSelection = useEditor((s) => s.nodeSelection);
  const flowEdges = useFlowEdges();
  const [nodes, setNodes] = useState<Node[]>([]);
  const [edgeSel, setEdgeSel] = useState<Set<string>>(new Set());
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const rf = useReactFlow();
  const wrapper = useRef<HTMLDivElement>(null);
  const pointer = useRef({ x: 0, y: 0 });
  const dragging = useRef(false);

  // Sync the view from the project, preserving measured sizes.
  useEffect(() => {
    const sel = new Set(nodeSelection);
    setNodes((prev) => {
      const prevById = new Map(prev.map((n) => [n.id, n]));
      return (graphNodes ?? []).map((gn) => {
        const p = prevById.get(gn.id);
        return {
          id: gn.id,
          type: "modulo",
          position: dragging.current && p ? p.position : gn.position,
          data: {},
          selected: sel.has(gn.id),
          measured: p?.measured,
        };
      });
    });
  }, [graphNodes, nodeSelection]);

  const edges = useMemo(() => flowEdges.map((e) => ({ ...e, selected: edgeSel.has(e.id) })), [flowEdges, edgeSel]);

  const onNodesChange = useCallback((changes: NodeChange[]) => {
    setNodes((ns) => applyNodeChanges(changes, ns));
    const positions: Record<string, { x: number; y: number }> = {};
    let selChanged = false;
    for (const c of changes) {
      if (c.type === "position" && c.position) positions[c.id] = c.position;
      if (c.type === "select") selChanged = true;
    }
    if (Object.keys(positions).length) A.moveNodes(positions, true);
    if (selChanged) {
      const cur = new Set(get().nodeSelection);
      for (const c of changes) if (c.type === "select") c.selected ? cur.add(c.id) : cur.delete(c.id);
      const ids = [...cur];
      set({ nodeSelection: ids });
      if (ids.length === 1) {
        const gn = get().project?.graph.nodes.find((n) => n.id === ids[0]);
        if (gn?.elementId && get().project?.elements[gn.elementId]) A.select([gn.elementId]);
      }
    }
  }, []);

  const onEdgesChange = useCallback((changes: EdgeChange[]) => {
    setEdgeSel((prev) => {
      const next = new Set(prev);
      for (const c of changes) if (c.type === "select") c.selected ? next.add(c.id) : next.delete(c.id);
      return next;
    });
  }, []);

  const isValidConnection: IsValidConnection = useCallback((c) => {
    const p = get().project;
    if (!p || !c.sourceHandle || !c.targetHandle) return false;
    return validateConnection(p, { source: c.source, sourceHandle: c.sourceHandle, target: c.target, targetHandle: c.targetHandle }).ok;
  }, []);

  const onConnect = useCallback((c: Connection) => {
    if (!c.sourceHandle || !c.targetHandle) return;
    A.connect({ source: c.source, sourceHandle: c.sourceHandle, target: c.target, targetHandle: c.targetHandle });
  }, []);

  const onDelete = useCallback(({ nodes: dn, edges: de }: { nodes: Node[]; edges: Edge[] }) => {
    const deadNodes = new Set(dn.map((n) => n.id));
    begin();
    // Deleting a container node must not unparent elements: keep structural wires of deleted nodes.
    A.removeEdges(de.filter((e) => !(e.id.startsWith(A.STRUCT_PREFIX) && (deadNodes.has(e.source) || deadNodes.has(e.target)))).map((e) => e.id));
    A.removeNodes([...deadNodes]);
    commit();
    setEdgeSel(new Set());
  }, []);

  const openAdd = (cx: number, cy: number) => setMenu({ x: cx, y: cy });

  const pick = (entry: CatalogEntry) => {
    const at = menu ?? { x: pointer.current.x, y: pointer.current.y };
    const pos = rf.screenToFlowPosition({ x: at.x, y: at.y });
    runEntry(entry, pos);
    setMenu(null);
  };

  // Keyboard: Shift+A add, Shift/Ctrl+D duplicate, Home frame all.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const a = document.activeElement as HTMLElement | null;
      if (a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || a.isContentEditable)) return;
      if (!wrapper.current?.matches(":hover") && !wrapper.current?.contains(document.activeElement)) return;
      if (e.shiftKey && e.code === "KeyA") {
        e.preventDefault();
        openAdd(pointer.current.x, pointer.current.y);
      } else if ((e.shiftKey || e.ctrlKey || e.metaKey) && e.code === "KeyD") {
        e.preventDefault();
        A.duplicateNodes(get().nodeSelection);
      } else if (e.code === "Home" || (e.shiftKey && e.code === "Digit1")) {
        e.preventDefault();
        void rf.fitView({ padding: 0.2, duration: 200 });
      } else if ((e.ctrlKey || e.metaKey) && e.code === "KeyA") {
        e.preventDefault();
        set({ nodeSelection: (get().project?.graph.nodes ?? []).map((n) => n.id) });
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [rf]);

  // Frame the graph on first open.
  useEffect(() => {
    const t = setTimeout(() => void rf.fitView({ padding: 0.25, maxZoom: 1 }), 60);
    return () => clearTimeout(t);
  }, [rf]);

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const pos = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY });
    const ref = e.dataTransfer.getData("application/x-modulo-element-ref");
    if (ref) {
      const el = get().project?.elements[ref];
      if (el) A.addNode(referenceTypeFor(el.type), pos, ref);
      return;
    }
    const key = e.dataTransfer.getData("application/x-modulo-node");
    const entry = CATALOG.find((c) => c.key === key);
    if (entry) runEntry(entry, pos);
  };

  const empty = (graphNodes ?? []).length === 0;

  return (
    <div
      ref={wrapper}
      className="absolute inset-0"
      onPointerMove={(e) => (pointer.current = { x: e.clientX, y: e.clientY })}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("application/x-modulo-node") || e.dataTransfer.types.includes("application/x-modulo-element-ref")) {
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
        }
      }}
      onDrop={onDrop}
    >
      <ReactFlow
        className="modulo-flow"
        colorMode="dark"
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        isValidConnection={isValidConnection}
        onDelete={onDelete}
        onNodeDragStart={() => {
          dragging.current = true;
          begin();
        }}
        onNodeDragStop={() => {
          dragging.current = false;
          commit();
        }}
        onPaneContextMenu={(e) => {
          e.preventDefault();
          openAdd(e.clientX, e.clientY);
        }}
        onPaneClick={() => {
          set({ nodeSelection: [] });
          setMenu(null);
        }}
        deleteKeyCode={["Delete", "Backspace", "x", "X"]}
        multiSelectionKeyCode={["Shift", "Control", "Meta"]}
        selectionOnDrag
        panOnDrag={[1, 2]}
        panActivationKeyCode="Space"
        selectionKeyCode={null}
        minZoom={0.15}
        maxZoom={2.5}
        defaultEdgeOptions={{ type: "default", interactionWidth: 14 }}
        connectionRadius={22}
        proOptions={{ hideAttribution: true }}
        zoomOnDoubleClick={false}
      >
        <Background variant={BackgroundVariant.Dots} gap={22} size={1} color="rgba(255,255,255,0.07)" />
        <MiniMap
          pannable
          zoomable
          position="bottom-right"
          style={{ width: 160, height: 100, marginRight: 296, marginBottom: 12 }}
          maskColor="rgba(10,10,10,0.72)"
          nodeColor={(n) => {
            const gn = get().project?.graph.nodes.find((x) => x.id === n.id);
            const d = gn && nodeDef(gn.type);
            return d ? CATEGORY_META[d.category].color : "#444";
          }}
          nodeStrokeWidth={0}
        />
      </ReactFlow>

      <div className="glass absolute left-1/2 top-3 z-10 flex h-9 -translate-x-1/2 items-center gap-1 rounded-[9px] px-1.5">
        <Button variant="ghost" icon={Plus} onClick={(e) => {
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
          openAdd(r.left, r.bottom + 6);
        }}>
          Add node
        </Button>
        <span className="kbd pr-1">Shift A</span>
        <div className="mx-1 h-4 w-px bg-line" />
        <IconButton icon={Maximize} size="sm" tip="Frame all (Home)" onClick={() => void rf.fitView({ padding: 0.2, duration: 200 })} />
      </div>

      {empty && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="max-w-[340px] text-center">
            <div className="text-[13px] font-medium text-fg">An empty graph</div>
            <div className="mt-1.5 text-[11.5px] leading-relaxed text-fg-muted">
              Drag elements from the Layers panel to reference them, then press <span className="kbd">Shift A</span> to add style, text, interaction and logic nodes. Wires change the real page.
            </div>
          </div>
        </div>
      )}

      {menu && <AddMenu x={menu.x} y={menu.y} onPick={pick} onClose={() => setMenu(null)} />}
    </div>
  );
}

export function NodeEditor() {
  return (
    <ReactFlowProvider>
      <Editor />
    </ReactFlowProvider>
  );
}
