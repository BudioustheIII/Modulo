import { NODE_DEFS } from "@/core/graph/registry";
import { CATEGORY_ORDER, type NodeCategory } from "@/core/graph/types";
import { ELEMENT_LABELS } from "@/core/model/factory";
import type { ElementType } from "@/core/model/types";
import * as A from "@/store/actions";

export interface CatalogEntry {
  key: string;
  label: string;
  category: NodeCategory;
  description: string;
  /** Node type created (for drag & drop); undefined for "create element" entries. */
  nodeType?: string;
  createElement?: ElementType;
}

const CREATE_ELEMENTS: ElementType[] = ["heading", "text", "button", "image", "link"];
const CREATE_CONTAINERS: ElementType[] = ["container", "flex", "grid", "stack", "section"];

export const CATALOG: CatalogEntry[] = (() => {
  const out: CatalogEntry[] = [];
  for (const cat of CATEGORY_ORDER) {
    for (const d of NODE_DEFS.filter((x) => x.category === cat)) {
      out.push({ key: d.type, label: d.reference ? `${d.label} reference` : d.label, category: cat, description: d.description, nodeType: d.type });
    }
    if (cat === "elements")
      for (const t of CREATE_ELEMENTS)
        out.push({ key: `new:${t}`, label: `New ${ELEMENT_LABELS[t]}`, category: cat, description: `Adds a ${ELEMENT_LABELS[t].toLowerCase()} to the page and references it`, createElement: t });
    if (cat === "containers")
      for (const t of CREATE_CONTAINERS)
        out.push({ key: `new:${t}`, label: `New ${ELEMENT_LABELS[t]}`, category: cat, description: `Adds a ${ELEMENT_LABELS[t].toLowerCase()} to the page and references it`, createElement: t });
  }
  return out;
})();

export function runEntry(entry: CatalogEntry, position: { x: number; y: number }) {
  if (entry.createElement) return A.addElementWithNode(entry.createElement, position);
  if (entry.nodeType) return A.addNode(entry.nodeType, position);
  return null;
}

export function searchCatalog(q: string): CatalogEntry[] {
  const s = q.trim().toLowerCase();
  if (!s) return CATALOG;
  return CATALOG.filter((e) => e.label.toLowerCase().includes(s) || e.category.includes(s) || e.description.toLowerCase().includes(s)).sort(
    (a, b) => Number(!a.label.toLowerCase().startsWith(s)) - Number(!b.label.toLowerCase().startsWith(s)),
  );
}
