/**
 * Modulo project data model.
 *
 * This is the single source of truth shared by the visual canvas, the node
 * editor, the code generator, the preview and the exporter. Nothing in here
 * knows about React or the editor UI.
 */

export const FORMAT_VERSION = 1;

export type ElementType =
  | "page"
  | "section"
  | "container"
  | "flex"
  | "grid"
  | "stack"
  | "text"
  | "heading"
  | "button"
  | "image"
  | "link"
  | "divider"
  | "spacer"
  | "video"
  | "audio"
  | "html"
  | "css"
  | "embed";

export type Breakpoint = "desktop" | "tablet" | "mobile";
export const BREAKPOINTS: Breakpoint[] = ["desktop", "tablet", "mobile"];

/** Which style layer an edit targets. */
export type StyleLayer = "base" | "tablet" | "mobile" | "hover";

/** Lock positions inside a parent: row (t/m/b) + column (l/c/r). */
export type AnchorPoint = "tl" | "tc" | "tr" | "ml" | "mc" | "mr" | "bl" | "bc" | "br";
export type Anchor = AnchorPoint | "none";
export const ANCHOR_LABELS: Record<AnchorPoint, string> = {
  tl: "Top left",
  tc: "Top center",
  tr: "Top right",
  ml: "Middle left",
  mc: "Center",
  mr: "Middle right",
  bl: "Bottom left",
  bc: "Bottom center",
  br: "Bottom right",
};
export const isAnchored = (a: Anchor | undefined): a is AnchorPoint => !!a && a !== "none";

/** `free` = children are positioned absolutely (x/y), like an artboard. */
export type DisplayMode = "free" | "block" | "flex" | "grid";

export interface StyleProps {
  // Layout (containers)
  display?: DisplayMode;
  flexDirection?: "row" | "column" | "row-reverse" | "column-reverse";
  justifyContent?: string;
  alignItems?: string;
  flexWrap?: "nowrap" | "wrap";
  gap?: number;
  gridColumns?: string;
  gridRows?: string;

  // Position (x/y apply inside a `free` parent, or when `pinned`)
  x?: number;
  y?: number;
  zIndex?: number;
  /** Taken out of the parent's flow and placed at x/y, whatever the parent's layout. */
  pinned?: boolean;
  /** Locked to a spot in the parent (row t/m/b + column l/c/r); overrides x/y. "none" cancels an inherited anchor. */
  anchor?: Anchor;

  // Size — CSS length strings: "240px", "100%", "auto", "fit-content", "50vw"
  width?: string;
  height?: string;
  minWidth?: string;
  minHeight?: string;
  maxWidth?: string;
  maxHeight?: string;
  flexGrow?: number;
  alignSelf?: string;

  // Spacing (px). Margins also accept "auto".
  paddingTop?: number;
  paddingRight?: number;
  paddingBottom?: number;
  paddingLeft?: number;
  marginTop?: number | "auto";
  marginRight?: number | "auto";
  marginBottom?: number | "auto";
  marginLeft?: number | "auto";

  // Fill
  backgroundColor?: string;
  backgroundImage?: string; // asset:<id> or URL
  backgroundSize?: "cover" | "contain" | "auto";
  backgroundPosition?: string;

  // Border
  borderWidth?: number;
  borderStyle?: "none" | "solid" | "dashed" | "dotted";
  borderColor?: string;
  borderRadius?: number;

  // Typography
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: number;
  lineHeight?: number;
  letterSpacing?: number;
  color?: string;
  textAlign?: "left" | "center" | "right" | "justify";
  textTransform?: "none" | "uppercase" | "lowercase" | "capitalize";
  fontStyle?: "normal" | "italic";
  textDecoration?: "none" | "underline" | "line-through";

  // Effects
  opacity?: number;
  boxShadow?: string;
  overflow?: "visible" | "hidden" | "auto";
  cursor?: string;
  objectFit?: "cover" | "contain" | "fill";
  transition?: string;

  // Visibility
  hidden?: boolean;
}

export type StyleKey = keyof StyleProps;

export interface ElementProps {
  text?: string;
  level?: 1 | 2 | 3 | 4 | 5 | 6;
  src?: string; // asset:<id> or URL
  alt?: string;
  href?: string;
  newTab?: boolean;
  html?: string;
  css?: string;
  controls?: boolean;
  autoplay?: boolean;
  loop?: boolean;
  muted?: boolean;
  /** Semantic tag override for containers (div, nav, header, footer, aside, article). */
  tag?: string;
}

export interface ElementNode {
  id: string;
  type: ElementType;
  name: string;
  parentId: string | null;
  children: string[];
  props: ElementProps;
  style: StyleProps;
  responsive: { tablet?: StyleProps; mobile?: StyleProps };
  hover?: StyleProps;
  locked?: boolean;
  /** Outliner state: children hidden in the layer tree. */
  collapsed?: boolean;
}

export interface Asset {
  id: string;
  name: string;
  mime: string;
  /** Data URL. Assets are embedded so a .modulo file is fully portable. */
  data: string;
  size: number;
}

export interface GraphNode {
  id: string;
  type: string;
  position: { x: number; y: number };
  /** Inline socket values and parameters, keyed by socket/param id. */
  values: Record<string, unknown>;
  /** For element/container reference nodes. */
  elementId?: string;
}

export interface GraphEdge {
  id: string;
  source: string;
  sourceHandle: string;
  target: string;
  targetHandle: string;
}

export interface Graph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface ProjectSettings {
  title: string;
  description: string;
  lang: string;
  fontFamily: string;
  backgroundColor: string;
  textColor: string;
  /** Canvas widths per breakpoint. */
  desktopWidth: number;
  tabletWidth: number;
  mobileWidth: number;
  /** Media-query thresholds (max-width) for the exported site. */
  tabletMax: number;
  mobileMax: number;
  gridSize: number;
}

export interface Project {
  id: string;
  name: string;
  settings: ProjectSettings;
  rootId: string;
  elements: Record<string, ElementNode>;
  assets: Record<string, Asset>;
  graph: Graph;
  createdAt: number;
  updatedAt: number;
}

/** On-disk envelope. */
export interface ProjectFile {
  format: "modulo";
  version: number;
  app: string;
  savedAt: number;
  project: Project;
}

export const CONTAINER_TYPES: ReadonlySet<ElementType> = new Set([
  "page",
  "section",
  "container",
  "flex",
  "grid",
  "stack",
]);

export const TEXT_TYPES: ReadonlySet<ElementType> = new Set(["text", "heading", "button", "link"]);

export function isContainerType(t: ElementType): boolean {
  return CONTAINER_TYPES.has(t);
}
