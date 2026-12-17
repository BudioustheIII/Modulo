import type { GraphNode, Project } from "../model/types";

export type SocketType = "element" | "style" | "text" | "number" | "color" | "image" | "boolean" | "trigger";

export type NodeCategory =
  | "elements"
  | "containers"
  | "layout"
  | "styling"
  | "text"
  | "images"
  | "interactions"
  | "logic";

export interface SelectOption {
  value: string;
  label: string;
}

export type Control =
  | { kind: "number"; min?: number; max?: number; step?: number; unit?: string; placeholder?: string }
  | { kind: "text"; placeholder?: string }
  | { kind: "textarea"; placeholder?: string }
  | { kind: "color" }
  | { kind: "select"; options: SelectOption[] }
  | { kind: "toggle" }
  | { kind: "image" };

export interface SocketDef {
  id: string;
  label: string;
  type: SocketType;
  /** Accepts several connections (values arrive as an array in order). */
  multi?: boolean;
  /** Inline editor shown when the socket is not connected. */
  control?: Control;
  default?: unknown;
  /** Structural sockets mirror the element tree instead of carrying values. */
  structural?: boolean;
}

export interface ParamDef {
  id: string;
  label: string;
  control: Control;
  default?: unknown;
}

export interface EvalCtx {
  node: GraphNode;
  project: Project;
  /** Value of a single input: connected value, else inline value, else default. */
  input<T = unknown>(id: string): T | undefined;
  /** All connected values of a multi input (falls back to the inline value). */
  inputs<T = unknown>(id: string): T[];
  connected(id: string): boolean;
  param<T = unknown>(id: string): T | undefined;
}

/** Runtime expression tree (booleans evaluated in the exported site). */
export type Expr =
  | { op: "const"; v: boolean }
  | { op: "var"; name: string }
  | { op: "not"; a: Expr }
  | { op: "and" | "or" | "xor"; a: Expr; b: Expr }
  | { op: "viewport"; cmp: "below" | "above"; w: number }
  | { op: "visible"; el: string };

export type ActionSpec =
  | { type: "visibility"; el: string; mode: "show" | "hide" | "toggle" }
  | { type: "class"; el: string; cls: string; mode: "toggle" | "add" | "remove" }
  | { type: "setText"; el: string; text: string }
  | { type: "openUrl"; url: string; newTab: boolean }
  | { type: "scrollTo"; el: string }
  | { type: "setVar"; name: string; mode: "true" | "false" | "toggle" }
  | { type: "branch"; cond: Expr }
  | { type: "delay"; ms: number };

export type EventKind = "click" | "mouseenter" | "mouseleave" | "load" | "inview";

export interface EventSpec {
  on: EventKind;
  el?: string;
  once?: boolean;
  /** Output socket id → trigger. */
  output: string;
}

export interface CompileCtx extends EvalCtx {
  /** Compiles a boolean input into an expression. */
  expr(id: string): Expr;
}

export interface NodeDef {
  type: string;
  label: string;
  category: NodeCategory;
  description: string;
  inputs: SocketDef[];
  outputs: SocketDef[];
  params?: ParamDef[];
  /** Inputs can depend on the referenced element (e.g. only text elements get Text). */
  dynamicInputs?(node: GraphNode, project: Project): SocketDef[];
  /** Static evaluation: returns a value for each output socket. */
  compute?(ctx: EvalCtx): Record<string, unknown>;
  /** Runtime boolean expression for an output. */
  expr?(ctx: CompileCtx, output: string): Expr;
  /** Runtime action; trigger outputs are wired automatically. */
  action?(ctx: CompileCtx): ActionSpec | null;
  /** Runtime event sources. */
  events?(ctx: CompileCtx): EventSpec[];
  /** Element/container reference nodes. */
  reference?: boolean;
  width?: number;
}

export const SOCKET_COLORS: Record<SocketType, string> = {
  element: "#d99a5e",
  style: "#a48be0",
  text: "#8fa3bf",
  number: "#a0a0a0",
  color: "#d8c065",
  image: "#5db3a8",
  boolean: "#d67f9c",
  trigger: "#e8e8e8",
};

export const SOCKET_LABELS: Record<SocketType, string> = {
  element: "Element",
  style: "Style",
  text: "Text",
  number: "Number",
  color: "Color",
  image: "Image",
  boolean: "Boolean",
  trigger: "Trigger",
};

export const CATEGORY_META: Record<NodeCategory, { label: string; color: string }> = {
  elements: { label: "Elements", color: "#b87a4b" },
  containers: { label: "Containers", color: "#a68a4a" },
  layout: { label: "Layout", color: "#4f8a72" },
  styling: { label: "Styling", color: "#7a68b8" },
  text: { label: "Text", color: "#5b7aa6" },
  images: { label: "Images", color: "#4b8f8a" },
  interactions: { label: "Interactions", color: "#a65a6c" },
  logic: { label: "Logic", color: "#6f7480" },
};

export const CATEGORY_ORDER: NodeCategory[] = [
  "elements",
  "containers",
  "layout",
  "styling",
  "text",
  "images",
  "interactions",
  "logic",
];
