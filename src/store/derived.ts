import { useMemo } from "react";
import { evaluateGraph, type GraphResult } from "@/core/graph/evaluate";
import type { Project } from "@/core/model/types";
import { useEditor } from "./editor";

let memo: { graph: Project["graph"]; elements: Project["elements"]; result: GraphResult } | null = null;

/** Graph evaluation, memoized on the graph and element table references. */
export function graphResultOf(p: Project): GraphResult {
  if (memo && memo.graph === p.graph && memo.elements === p.elements) return memo.result;
  const result = evaluateGraph(p);
  memo = { graph: p.graph, elements: p.elements, result };
  return result;
}

export function useGraphResult(): GraphResult | null {
  const project = useEditor((s) => s.project);
  return useMemo(() => (project ? graphResultOf(project) : null), [project]);
}

export function useProject(): Project {
  const p = useEditor((s) => s.project);
  if (!p) throw new Error("No project open");
  return p;
}
