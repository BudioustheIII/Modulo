/**
 * "Starter landing page" template: a small responsive site whose navigation
 * menu, hero copy and button states are driven by the node graph, so a new
 * user immediately sees canvas, breakpoints and nodes working together.
 */
import { createElement, createEmptyProject, uid, ELEMENT_LABELS } from "../model/factory";
import { insertElement } from "../model/tree";
import type { ElementNode, ElementProps, ElementType, GraphEdge, GraphNode, Project, StyleProps } from "../model/types";

export function buildStarterProject(name: string): Project {
  const p = createEmptyProject(name);
  p.settings.title = name;
  p.settings.description = "Built with Modulo";

  const add = (
    parent: string,
    type: ElementType,
    elName: string,
    style: StyleProps,
    props: ElementProps = {},
    responsive: ElementNode["responsive"] = {},
    hover?: StyleProps,
  ): string => {
    const el = createElement(type, { name: elName || ELEMENT_LABELS[type] });
    el.style = { ...el.style, ...style };
    el.props = { ...el.props, ...props };
    el.responsive = responsive;
    if (hover) el.hover = hover;
    insertElement(p, el, parent);
    return el.id;
  };
  const root = p.rootId;
  p.elements[root].style.backgroundColor = "#ffffff";

  // ── Navigation
  const nav = add(root, "flex", "Navigation", {
    width: "100%",
    minHeight: "72px",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 16,
    paddingBottom: 16,
    paddingLeft: 48,
    paddingRight: 48,
    backgroundColor: "#ffffff",
  }, { tag: "header" }, { mobile: { paddingLeft: 20, paddingRight: 20 } });
  add(nav, "heading", "Logo", { fontSize: 20, fontWeight: 700, letterSpacing: -0.4, width: "auto" }, { text: "Northwind", level: 3 });
  const links = add(nav, "flex", "Nav Links", {
    width: "auto",
    minHeight: "auto",
    gap: 28,
    paddingTop: 0,
    paddingBottom: 0,
    paddingLeft: 0,
    paddingRight: 0,
  }, { tag: "nav" }, { tablet: { hidden: true } });
  for (const t of ["Product", "Features", "Pricing"]) {
    add(links, "link", `${t} Link`, { color: "#3f3f46", textDecoration: "none", fontSize: 15 }, { text: t, href: "#features" }, {}, { color: "#09090b" });
  }
  add(nav, "button", "Nav CTA", { paddingTop: 10, paddingBottom: 10, paddingLeft: 16, paddingRight: 16, fontSize: 14 }, { text: "Sign up" }, { tablet: { hidden: true } });
  const menuBtn = add(nav, "button", "Menu Button", {
    hidden: true,
    backgroundColor: "#f4f4f5",
    color: "#111111",
    paddingTop: 8,
    paddingBottom: 8,
    paddingLeft: 14,
    paddingRight: 14,
    fontSize: 14,
  }, { text: "Menu" }, { tablet: { hidden: false } });

  const mobileMenu = add(root, "stack", "Mobile Menu", {
    hidden: true,
    width: "100%",
    gap: 4,
    paddingTop: 8,
    paddingBottom: 16,
    paddingLeft: 20,
    paddingRight: 20,
    backgroundColor: "#fafafa",
    minHeight: "auto",
  }, { tag: "nav" });
  for (const t of ["Product", "Features", "Pricing", "Sign up"]) {
    add(mobileMenu, "link", `Menu ${t}`, { fontSize: 17, color: "#18181b", textDecoration: "none", paddingTop: 10, paddingBottom: 10 }, { text: t, href: "#features" });
  }

  // ── Hero (free layout on desktop, stacked on tablet/mobile)
  const hero = add(root, "section", "Hero", { height: "600px", backgroundColor: "#fafafa" }, {}, {
    tablet: {
      display: "flex",
      flexDirection: "column",
      alignItems: "flex-start",
      gap: 20,
      height: "auto",
      paddingTop: 56,
      paddingBottom: 56,
      paddingLeft: 32,
      paddingRight: 32,
    },
    mobile: { paddingLeft: 20, paddingRight: 20, paddingTop: 40, paddingBottom: 40 },
  });
  const heroTitle = add(hero, "heading", "Hero Title", { x: 96, y: 150, width: "560px", fontSize: 64, letterSpacing: -1.6, lineHeight: 1.05 }, { text: "Hero title", level: 1 }, {
    tablet: { width: "100%", fontSize: 52 },
    mobile: { fontSize: 40, letterSpacing: -1 },
  });
  add(hero, "text", "Hero Copy", { x: 96, y: 300, width: "460px", fontSize: 18, color: "#52525b" }, {
    text: "Design pages on a canvas, connect behaviour with nodes, and export a clean website that runs anywhere.",
  }, { tablet: { width: "100%" } });
  const heroCta = add(hero, "button", "Hero CTA", { x: 96, y: 410, paddingTop: 14, paddingBottom: 14, paddingLeft: 24, paddingRight: 24, fontSize: 16 }, { text: "Explore features" });
  add(hero, "image", "Hero Image", { x: 712, y: 100, width: "472px", height: "400px", borderRadius: 16 }, { alt: "Product preview" }, {
    tablet: { width: "100%", height: "320px" },
    mobile: { height: "220px" },
  });

  // ── Features
  const features = add(root, "section", "Features", {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: 40,
    height: "auto",
    paddingTop: 96,
    paddingBottom: 96,
    paddingLeft: 48,
    paddingRight: 48,
  }, { tag: "section" }, { mobile: { paddingTop: 56, paddingBottom: 56, paddingLeft: 20, paddingRight: 20, gap: 28 } });
  add(features, "heading", "Features Title", { fontSize: 40, textAlign: "center", width: "auto" }, { text: "Everything connects", level: 2 }, { mobile: { fontSize: 30 } });
  const grid = add(features, "grid", "Feature Grid", {
    width: "100%",
    maxWidth: "1100px",
    gap: 24,
    paddingTop: 0,
    paddingBottom: 0,
    paddingLeft: 0,
    paddingRight: 0,
    gridColumns: "repeat(3, minmax(0, 1fr))",
  }, {}, { tablet: { gridColumns: "repeat(2, minmax(0, 1fr))" }, mobile: { gridColumns: "minmax(0, 1fr)" } });
  const cards: [string, string][] = [
    ["Visual canvas", "Drag elements, nest containers and fine-tune every breakpoint."],
    ["Node graph", "Wire styles, text and interactions together like a shader graph."],
    ["Clean export", "Plain HTML, CSS and a tiny script. No lock-in, no runtime."],
  ];
  cards.forEach(([title, body], i) => {
    const card = add(grid, "stack", `Card ${i + 1}`, {
      width: "auto",
      gap: 10,
      paddingTop: 28,
      paddingBottom: 28,
      paddingLeft: 28,
      paddingRight: 28,
      backgroundColor: "#ffffff",
      borderStyle: "solid",
      borderWidth: 1,
      borderColor: "#e4e4e7",
      borderRadius: 14,
      transition: "all 0.2s ease",
    }, {}, {}, { boxShadow: "0 12px 32px rgba(0,0,0,0.08)" });
    add(card, "heading", `Card ${i + 1} Title`, { fontSize: 20, fontWeight: 600, width: "auto", letterSpacing: -0.2 }, { text: title, level: 3 });
    add(card, "text", `Card ${i + 1} Body`, { width: "auto", fontSize: 15, color: "#52525b" }, { text: body });
  });

  // ── Footer
  const footer = add(root, "flex", "Footer", {
    width: "100%",
    justifyContent: "space-between",
    paddingTop: 28,
    paddingBottom: 28,
    paddingLeft: 48,
    paddingRight: 48,
    backgroundColor: "#0a0a0a",
    color: "#a1a1aa",
  }, { tag: "footer" }, { mobile: { flexDirection: "column", alignItems: "flex-start", gap: 8, paddingLeft: 20, paddingRight: 20 } });
  add(footer, "text", "Footer Note", { width: "auto", fontSize: 14, color: "#a1a1aa" }, { text: "© Northwind. Made with Modulo." });
  add(footer, "link", "Footer Link", { fontSize: 14, color: "#e4e4e7" }, { text: "Back to top", href: "#" });

  // ── Node graph
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const node = (type: string, x: number, y: number, values: Record<string, unknown> = {}, elementId?: string) => {
    const n: GraphNode = { id: uid("n"), type, position: { x, y }, values, elementId };
    nodes.push(n);
    return n.id;
  };
  const wire = (source: string, sourceHandle: string, target: string, targetHandle: string) =>
    edges.push({ id: uid("w"), source, sourceHandle, target, targetHandle });

  // Menu button toggles a variable; the mobile menu is visible while it's on and the window is narrow.
  const nMenuBtn = node("element", 0, 0, {}, menuBtn);
  const nClick = node("event.click", 260, 0);
  const nSetVar = node("logic.setVariable", 500, 0, { name: "menuOpen", mode: "toggle" });
  const nVar = node("logic.variable", 260, 190, { name: "menuOpen", initial: false });
  const nViewport = node("logic.viewport", 260, 330, { cmp: "below", width: 992 });
  const nAnd = node("logic.boolean", 520, 220, { op: "and" });
  const nMenu = node("container", 760, 180, {}, mobileMenu);
  wire(nMenuBtn, "element", nClick, "element");
  wire(nClick, "trigger", nSetVar, "trigger");
  wire(nVar, "value", nAnd, "a");
  wire(nViewport, "value", nAnd, "b");
  wire(nAnd, "value", nMenu, "visible");

  // Hero copy comes from a Text node.
  const nText = node("text.value", 0, 520, { text: "Build websites visually." });
  const nTitle = node("element", 300, 520, {}, heroTitle);
  wire(nText, "text", nTitle, "text");

  // Hero button: hover style from nodes, click scrolls to the features section.
  const nColor = node("value.color", 0, 760, { color: "#3b3b3f" });
  const nBg = node("style.background", 220, 740);
  const nHover = node("style.hover", 460, 760);
  const nCta = node("element", 700, 700, {}, heroCta);
  const nCtaClick = node("event.click", 940, 700);
  const nFeatures = node("container", 940, 860, {}, features);
  const nScroll = node("action.scrollTo", 1180, 720);
  wire(nColor, "color", nBg, "color");
  wire(nBg, "style", nHover, "style");
  wire(nHover, "style", nCta, "style");
  wire(nCta, "element", nCtaClick, "element");
  wire(nCtaClick, "trigger", nScroll, "trigger");
  wire(nFeatures, "element", nScroll, "target");

  p.graph = { nodes, edges };
  return p;
}
