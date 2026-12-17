import type { ElementNode, ElementType, Project, ProjectSettings, StyleProps, ElementProps } from "./types";

const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

export function uid(prefix = ""): string {
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  let s = "";
  for (const b of bytes) s += ALPHABET[b % ALPHABET.length];
  return prefix + s;
}

export const ELEMENT_LABELS: Record<ElementType, string> = {
  page: "Page",
  section: "Section",
  container: "Container",
  flex: "Flex",
  grid: "Grid",
  stack: "Stack",
  text: "Text",
  heading: "Heading",
  button: "Button",
  image: "Image",
  link: "Link",
  divider: "Divider",
  spacer: "Spacer",
  video: "Video",
  audio: "Audio",
  html: "Custom HTML",
  css: "Custom CSS",
  embed: "Embed",
};

export const PLACEHOLDER_IMAGE =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200"><rect width="320" height="200" fill="#e9e9ec"/><path d="M118 128l28-34 22 26 14-16 26 24z" fill="#c4c4cc"/><circle cx="196" cy="80" r="11" fill="#c4c4cc"/></svg>`,
  );

interface Template {
  props?: ElementProps;
  style: StyleProps;
}

const TEMPLATES: Record<ElementType, Template> = {
  page: {
    style: { display: "flex", flexDirection: "column", width: "100%", minHeight: "100vh" },
  },
  section: {
    props: { tag: "section" },
    style: { display: "free", width: "100%", height: "560px", backgroundColor: "#ffffff" },
  },
  container: {
    style: {
      display: "free",
      width: "320px",
      height: "200px",
      backgroundColor: "#f4f4f5",
      borderRadius: 8,
    },
  },
  flex: {
    style: {
      display: "flex",
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "flex-start",
      gap: 12,
      width: "480px",
      height: "auto",
      minHeight: "64px",
      paddingTop: 16,
      paddingRight: 16,
      paddingBottom: 16,
      paddingLeft: 16,
    },
  },
  grid: {
    style: {
      display: "grid",
      gridColumns: "repeat(3, 1fr)",
      gap: 16,
      width: "640px",
      height: "auto",
      minHeight: "120px",
      paddingTop: 16,
      paddingRight: 16,
      paddingBottom: 16,
      paddingLeft: 16,
    },
  },
  stack: {
    style: {
      display: "flex",
      flexDirection: "column",
      alignItems: "stretch",
      gap: 12,
      width: "320px",
      height: "auto",
      minHeight: "64px",
    },
  },
  text: {
    props: { text: "Write something meaningful here. Double-click to edit this text." },
    style: { width: "320px", fontSize: 16, lineHeight: 1.55, color: "#3f3f46" },
  },
  heading: {
    props: { text: "Heading", level: 2 },
    style: { width: "auto", fontSize: 40, fontWeight: 700, lineHeight: 1.15, letterSpacing: -0.5, color: "#09090b" },
  },
  button: {
    props: { text: "Get started", href: "" },
    style: {
      paddingTop: 12,
      paddingRight: 20,
      paddingBottom: 12,
      paddingLeft: 20,
      backgroundColor: "#111111",
      color: "#ffffff",
      fontSize: 15,
      fontWeight: 500,
      borderRadius: 8,
      borderStyle: "none",
      cursor: "pointer",
      transition: "all 0.2s ease",
    },
  },
  image: {
    props: { src: PLACEHOLDER_IMAGE, alt: "" },
    style: { width: "320px", height: "200px", objectFit: "cover", borderRadius: 8 },
  },
  link: {
    props: { text: "Learn more", href: "#" },
    style: { fontSize: 15, color: "#2563eb", textDecoration: "underline" },
  },
  divider: {
    style: { width: "320px", height: "1px", backgroundColor: "#e4e4e7" },
  },
  spacer: {
    style: { width: "100%", height: "48px" },
  },
  video: {
    props: { src: "", controls: true },
    style: { width: "480px", height: "270px", backgroundColor: "#000000", borderRadius: 8, objectFit: "cover" },
  },
  audio: {
    props: { src: "", controls: true },
    style: { width: "320px", height: "54px" },
  },
  html: {
    props: {
      html: '<div style="padding:16px;border:1px dashed #bbb;border-radius:8px;font:14px system-ui">Custom HTML block</div>',
    },
    style: { width: "320px" },
  },
  css: {
    props: { css: "/* Custom CSS — applied to the whole page */\n" },
    style: {},
  },
  embed: {
    props: { src: "" },
    style: { width: "480px", height: "270px", borderRadius: 8, borderStyle: "none" },
  },
};

export function createElement(type: ElementType, overrides: Partial<ElementNode> = {}): ElementNode {
  const t = TEMPLATES[type];
  return {
    id: uid("e"),
    type,
    name: ELEMENT_LABELS[type],
    parentId: null,
    children: [],
    props: structuredClone(t.props ?? {}),
    style: structuredClone(t.style),
    responsive: {},
    ...overrides,
  };
}

export const DEFAULT_SETTINGS: ProjectSettings = {
  title: "Untitled site",
  description: "",
  lang: "en",
  fontFamily: "inter",
  backgroundColor: "#ffffff",
  textColor: "#111111",
  desktopWidth: 1280,
  tabletWidth: 768,
  mobileWidth: 390,
  tabletMax: 991,
  mobileMax: 767,
  gridSize: 8,
};

export function createEmptyProject(name: string): Project {
  const root = createElement("page", { name: "Page" });
  const now = Date.now();
  return {
    id: uid("p"),
    name,
    settings: { ...DEFAULT_SETTINGS, title: name },
    rootId: root.id,
    elements: { [root.id]: root },
    assets: {},
    graph: { nodes: [], edges: [] },
    createdAt: now,
    updatedAt: now,
  };
}
