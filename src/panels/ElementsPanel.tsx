import { useState } from "react";
import { Search } from "lucide-react";
import { ELEMENT_LABELS } from "@/core/model/factory";
import type { ElementType } from "@/core/model/types";
import { addElement } from "@/store/actions";
import { ELEMENT_ICONS } from "./icons";

const CATEGORIES: { title: string; items: { type: ElementType; label?: string; hint: string }[] }[] = [
  {
    title: "Basic",
    items: [
      { type: "container", hint: "Free-layout box: children are positioned anywhere" },
      { type: "text", hint: "Paragraph text" },
      { type: "heading", hint: "Heading (h1–h6)" },
      { type: "button", hint: "Button or button-styled link" },
      { type: "image", hint: "Image from assets or URL" },
      { type: "link", hint: "Text link" },
      { type: "divider", hint: "Horizontal rule" },
      { type: "spacer", hint: "Empty vertical space" },
    ],
  },
  {
    title: "Layout",
    items: [
      { type: "flex", label: "Flex", hint: "Children in a row" },
      { type: "grid", label: "Grid", hint: "Children in columns" },
      { type: "stack", label: "Stack", hint: "Children stacked vertically" },
      { type: "section", hint: "Full-width page section" },
    ],
  },
  {
    title: "Media",
    items: [
      { type: "image", hint: "Image from assets or URL" },
      { type: "video", hint: "Video player" },
      { type: "audio", hint: "Audio player" },
    ],
  },
  {
    title: "Advanced",
    items: [
      { type: "html", label: "Custom HTML", hint: "Raw HTML block" },
      { type: "css", label: "Custom CSS", hint: "Stylesheet applied to the page" },
      { type: "embed", hint: "Embed a page by URL (maps, videos…)" },
    ],
  },
];

export function ElementsPanel() {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="px-2 pb-2">
        <div className="field flex items-center gap-1.5">
          <Search size={12} className="text-fg-faint" />
          <input
            className="h-full w-full bg-transparent text-[11px] outline-none placeholder:text-fg-faint"
            placeholder="Search elements"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
          />
        </div>
      </div>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {CATEGORIES.map((cat) => {
          const items = cat.items.filter((i) => !q || (i.label ?? ELEMENT_LABELS[i.type]).toLowerCase().includes(q) || i.hint.toLowerCase().includes(q));
          if (!items.length) return null;
          return (
            <div key={cat.title} className="mb-2">
              <div className="section-title px-1 pb-1 pt-1.5">{cat.title}</div>
              <div className="grid grid-cols-2 gap-px">
                {items.map((item) => {
                  const Icon = ELEMENT_ICONS[item.type];
                  return (
                    <button
                      key={`${cat.title}-${item.type}`}
                      type="button"
                      draggable
                      data-tip={`${item.hint} — drag onto the canvas or click to insert`}
                      onDragStart={(e) => {
                        e.dataTransfer.setData("application/x-modulo-element", item.type);
                        e.dataTransfer.effectAllowed = "copy";
                      }}
                      onClick={() => addElement(item.type)}
                      className="flex h-[30px] items-center gap-2 rounded-md px-2 text-left text-[11.5px] text-fg/90 transition-colors hover:bg-white/[0.06] active:bg-white/[0.09]"
                    >
                      <Icon size={14} strokeWidth={1.5} className="shrink-0 text-fg-muted" />
                      <span className="truncate">{item.label ?? ELEMENT_LABELS[item.type]}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
