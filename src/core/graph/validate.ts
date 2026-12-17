import { isAncestor } from "../model/tree";
import { isContainerType, type GraphEdge, type Project } from "../model/types";
import { inputSockets } from "./evaluate";
import { nodeDef } from "./registry";
import type { SocketDef, SocketType } from "./types";

/** Which source types each input type accepts. */
const ACCEPTS: Record<SocketType, SocketType[]> = {
  element: ["element"],
  style: ["style"],
  text: ["text", "number"],
  number: ["number"],
  color: ["color"],
  image: ["image", "text"],
  boolean: ["boolean"],
  trigger: ["trigger"],
};

export interface Connection {
  source: string;
  sourceHandle: string;
  target: string;
  targetHandle: string;
}

export interface SocketInfo {
  input?: SocketDef;
  output?: SocketDef;
}

export function findSockets(project: Project, c: Connection): SocketInfo {
  const src = project.graph.nodes.find((n) => n.id === c.source);
  const dst = project.graph.nodes.find((n) => n.id === c.target);
  const sdef = src && nodeDef(src.type);
  const ddef = dst && nodeDef(dst.type);
  return {
    output: sdef?.outputs.find((o) => o.id === c.sourceHandle),
    input: ddef && dst ? inputSockets(ddef, dst, project).find((i) => i.id === c.targetHandle) : undefined,
  };
}

function reaches(edges: GraphEdge[], from: string, to: string): boolean {
  const stack = [from];
  const seen = new Set<string>();
  while (stack.length) {
    const cur = stack.pop()!;
    if (cur === to) return true;
    if (seen.has(cur)) continue;
    seen.add(cur);
    for (const e of edges) if (e.source === cur) stack.push(e.target);
  }
  return false;
}

export function validateConnection(project: Project, c: Connection): { ok: true } | { ok: false; reason: string } {
  if (c.source === c.target) return { ok: false, reason: "A node cannot connect to itself" };
  const { input, output } = findSockets(project, c);
  if (!input || !output) return { ok: false, reason: "Unknown socket" };
  if (!ACCEPTS[input.type].includes(output.type))
    return { ok: false, reason: `${input.label} expects ${input.type}, got ${output.type}` };

  if (input.structural) {
    const src = project.graph.nodes.find((n) => n.id === c.source)!;
    const dst = project.graph.nodes.find((n) => n.id === c.target)!;
    const childId = src.elementId;
    const containerId = dst.elementId;
    if (!childId || !project.elements[childId]) return { ok: false, reason: "Only element nodes can become children" };
    if (!containerId || !project.elements[containerId]) return { ok: false, reason: "Container node has no element" };
    if (!isContainerType(project.elements[containerId].type)) return { ok: false, reason: "Target is not a container" };
    if (childId === project.rootId) return { ok: false, reason: "The page cannot be nested" };
    if (childId === containerId || isAncestor(project, childId, containerId))
      return { ok: false, reason: "A container cannot be placed inside itself" };
    return { ok: true };
  }

  const edges = project.graph.edges.filter((e) => !(e.target === c.target && e.targetHandle === c.targetHandle && !input.multi));
  if (reaches(edges, c.target, c.source)) return { ok: false, reason: "This connection would create a loop" };
  return { ok: true };
}
