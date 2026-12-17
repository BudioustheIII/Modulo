/**
 * Node graph engine.
 *
 * Evaluates the project graph into:
 *  - element overrides (styles / text / sources driven by nodes), applied on
 *    top of the document by the canvas, the preview and the exporter;
 *  - a runtime program (events → actions, bindings, variables) executed by
 *    the exported site's small runtime script.
 */
import { mergeLayers, type StyleLayers } from "../codegen/style";
import type { GraphEdge, GraphNode, Project } from "../model/types";
import { nodeDef } from "./registry";
import type { ActionSpec, CompileCtx, EventKind, Expr, NodeDef, SocketDef, SocketType } from "./types";

export interface ElementOverride {
  style?: StyleLayers;
  text?: string;
  src?: string;
  href?: string;
}

export type RuntimeAction = ActionSpec & { outs: Record<string, string[]> };

export interface RuntimeEvent {
  on: EventKind;
  el?: string;
  once?: boolean;
  run: string[];
}

export interface RuntimeProgram {
  vars: Record<string, boolean>;
  events: RuntimeEvent[];
  actions: Record<string, RuntimeAction>;
  bindings: { el: string; expr: Expr }[];
}

export interface ClassStyle {
  cls: string;
  el: string;
  style: StyleLayers;
}

export interface GraphResult {
  overrides: Record<string, ElementOverride>;
  program: RuntimeProgram;
  classStyles: ClassStyle[];
  /** Elements whose visibility can change at runtime. */
  dynamicVisibility: string[];
  errors: Record<string, string>;
  hasRuntime: boolean;
}

export const EMPTY_OVERRIDE: ElementOverride = Object.freeze({}) as ElementOverride;

export function inputSockets(def: NodeDef, node: GraphNode, project: Project): SocketDef[] {
  return def.dynamicInputs ? def.dynamicInputs(node, project) : def.inputs;
}

function coerce(v: unknown, from: SocketType | undefined, to: SocketType): unknown {
  if (v === undefined) return v;
  if (to === "text" && from === "number") return String(v);
  return v;
}

export function evaluateGraph(project: Project): GraphResult {
  const { nodes, edges } = project.graph;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const inEdges = new Map<string, GraphEdge[]>();
  const outEdges = new Map<string, GraphEdge[]>();
  for (const e of edges) {
    if (!byId.has(e.source) || !byId.has(e.target)) continue;
    const ik = `${e.target}:${e.targetHandle}`;
    const ok = `${e.source}:${e.sourceHandle}`;
    (inEdges.get(ik) ?? inEdges.set(ik, []).get(ik)!).push(e);
    (outEdges.get(ok) ?? outEdges.set(ok, []).get(ok)!).push(e);
  }

  const errors: Record<string, string> = {};
  const cache = new Map<string, Record<string, unknown>>();
  const visiting = new Set<string>();
  const exprVisiting = new Set<string>();

  const outputType = (node: GraphNode, handle: string): SocketType | undefined =>
    nodeDef(node.type)?.outputs.find((o) => o.id === handle)?.type;

  function outputsOf(nodeId: string): Record<string, unknown> {
    const cached = cache.get(nodeId);
    if (cached) return cached;
    const node = byId.get(nodeId);
    const def = node && nodeDef(node.type);
    if (!node || !def?.compute) return {};
    if (visiting.has(nodeId)) {
      errors[nodeId] = "Cycle detected";
      return {};
    }
    visiting.add(nodeId);
    let out: Record<string, unknown> = {};
    try {
      out = def.compute(ctxFor(node, def));
    } catch (err) {
      errors[nodeId] = err instanceof Error ? err.message : String(err);
    }
    visiting.delete(nodeId);
    cache.set(nodeId, out);
    return out;
  }

  function compileExpr(nodeId: string, handle: string): Expr {
    const node = byId.get(nodeId);
    const def = node && nodeDef(node.type);
    if (!node || !def?.expr) return { op: "const", v: false };
    const key = `${nodeId}:${handle}`;
    if (exprVisiting.has(key)) {
      errors[nodeId] = "Cycle detected";
      return { op: "const", v: false };
    }
    exprVisiting.add(key);
    try {
      return def.expr(ctxFor(node, def), handle);
    } finally {
      exprVisiting.delete(key);
    }
  }

  function ctxFor(node: GraphNode, def: NodeDef): CompileCtx {
    const sockets = inputSockets(def, node, project);
    const socket = (id: string) => sockets.find((s) => s.id === id);
    const edgesInto = (id: string) => inEdges.get(`${node.id}:${id}`) ?? [];
    const valueFrom = (e: GraphEdge, to: SocketType) => {
      const src = byId.get(e.source)!;
      return coerce(outputsOf(e.source)[e.sourceHandle], outputType(src, e.sourceHandle), to);
    };
    const inline = (id: string) => {
      const v = node.values[id];
      return v !== undefined ? v : socket(id)?.default;
    };
    return {
      node,
      project,
      connected: (id) => edgesInto(id).length > 0,
      input: <T,>(id: string) => {
        const s = socket(id);
        const es = edgesInto(id);
        if (es.length && s) return valueFrom(es[es.length - 1], s.type) as T;
        return inline(id) as T | undefined;
      },
      inputs: <T,>(id: string) => {
        const s = socket(id);
        const es = edgesInto(id);
        if (es.length && s) return es.map((e) => valueFrom(e, s.type)).filter((v) => v !== undefined) as T[];
        const v = s?.control ? inline(id) : undefined;
        return (v === undefined ? [] : [v]) as T[];
      },
      param: <T,>(id: string) => {
        const v = node.values[id];
        return (v !== undefined ? v : def.params?.find((p) => p.id === id)?.default) as T | undefined;
      },
      expr: (id: string) => {
        const es = edgesInto(id);
        if (es.length) return compileExpr(es[es.length - 1].source, es[es.length - 1].sourceHandle);
        return { op: "const", v: !!inline(id) };
      },
    };
  }

  // ── Static overrides from reference nodes
  const overrides: Record<string, ElementOverride> = {};
  const program: RuntimeProgram = { vars: {}, events: [], actions: {}, bindings: [] };
  const dynamicVisibility = new Set<string>();
  const classStyles: ClassStyle[] = [];

  for (const node of nodes) {
    const def = nodeDef(node.type);
    if (!def) {
      errors[node.id] = `Unknown node type "${node.type}"`;
      continue;
    }
    if (!def.reference) continue;
    if (!node.elementId) {
      errors[node.id] = "Choose an element";
      continue;
    }
    const el = project.elements[node.elementId];
    if (!el) {
      errors[node.id] = "Element no longer exists";
      continue;
    }
    const ctx = ctxFor(node, def);
    const o: ElementOverride = { ...overrides[el.id] };
    let touched = false;
    const styles = ctx.inputs<StyleLayers>("style");
    if (styles.length) {
      o.style = mergeLayers(o.style, ...styles);
      touched = true;
    }
    if (ctx.connected("text")) {
      o.text = String(ctx.input("text") ?? "");
      touched = true;
    }
    if (ctx.connected("image")) {
      o.src = String(ctx.input("image") ?? "");
      touched = true;
    }
    if (ctx.connected("link")) {
      o.href = String(ctx.input("link") ?? "");
      touched = true;
    }
    if (ctx.connected("visible")) {
      program.bindings.push({ el: el.id, expr: ctx.expr("visible") });
      dynamicVisibility.add(el.id);
    }
    if (touched) overrides[el.id] = o;
  }

  // ── Runtime program
  const downstream = (nodeId: string, handle: string): string[] => {
    const ids: string[] = [];
    for (const e of outEdges.get(`${nodeId}:${handle}`) ?? []) {
      const target = byId.get(e.target);
      const tdef = target && nodeDef(target.type);
      if (tdef?.action && compileAction(target!)) ids.push(target!.id);
    }
    return ids;
  };

  const compiling = new Set<string>();
  function compileAction(node: GraphNode): boolean {
    if (program.actions[node.id]) return true;
    if (compiling.has(node.id)) return false;
    const def = nodeDef(node.type)!;
    compiling.add(node.id);
    try {
      const ctx = ctxFor(node, def);
      const spec = def.action!(ctx);
      if (!spec) {
        errors[node.id] = def.inputs.some((i) => i.id === "target") ? "Connect a target element" : "Incomplete settings";
        return false;
      }
      const action = { ...spec, outs: {} } as RuntimeAction;
      program.actions[node.id] = action;
      for (const out of def.outputs) if (out.type === "trigger") action.outs[out.id] = downstream(node.id, out.id);
      if (spec.type === "visibility") dynamicVisibility.add(spec.el);
      if (spec.type === "class") classStyles.push({ cls: spec.cls, el: spec.el, style: mergeLayers(...ctx.inputs<StyleLayers>("style")) });
      return true;
    } catch (err) {
      errors[node.id] = err instanceof Error ? err.message : String(err);
      return false;
    } finally {
      compiling.delete(node.id);
    }
  }

  for (const node of nodes) {
    const def = nodeDef(node.type);
    if (!def) continue;
    if (node.type === "logic.variable") {
      const ctx = ctxFor(node, def);
      program.vars[String(ctx.param("name") || "state")] = !!ctx.param("initial");
    }
    if (def.events) {
      const ctx = ctxFor(node, def);
      for (const spec of def.events(ctx)) {
        if (spec.on !== "load" && !spec.el) {
          errors[node.id] = "Connect an element";
          continue;
        }
        const run = downstream(node.id, spec.output);
        if (run.length) program.events.push({ on: spec.on, el: spec.el, once: spec.once, run });
      }
    }
    if (node.type === "logic.setVariable") {
      const name = String(node.values.name ?? "open");
      if (!(name in program.vars)) program.vars[name] = false;
    }
  }

  // Bindings may also be evaluated on actions that were never triggered; that's fine.
  const hasRuntime = program.events.length > 0 || program.bindings.length > 0;
  return {
    overrides,
    program,
    classStyles,
    dynamicVisibility: [...dynamicVisibility],
    errors,
    hasRuntime,
  };
}
