import { useState } from "react";
import { Search } from "lucide-react";
import { CATEGORY_META, CATEGORY_ORDER } from "@/core/graph/types";
import { cn } from "@/ui/cn";
import { searchCatalog } from "./catalog";

/** Left-panel list of nodes, draggable into the node editor. */
export function NodeLibrary() {
  const [query, setQuery] = useState("");
  const results = searchCatalog(query);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="px-2 pb-2">
        <div className="field flex items-center gap-1.5">
          <Search size={12} className="text-fg-faint" />
          <input
            className="h-full w-full bg-transparent text-[11px] outline-none placeholder:text-fg-faint"
            placeholder="Search nodes"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
          />
        </div>
      </div>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {CATEGORY_ORDER.map((cat) => {
          const items = results.filter((r) => r.category === cat);
          if (!items.length) return null;
          return (
            <div key={cat} className="mb-1.5">
              <div className="flex items-center gap-1.5 px-1 pb-1 pt-1.5">
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: CATEGORY_META[cat].color }} />
                <span className="section-title">{CATEGORY_META[cat].label}</span>
              </div>
              {items.map((item) => (
                <div
                  key={item.key}
                  draggable
                  data-tip={`${item.description} — drag into the graph`}
                  onDragStart={(e) => {
                    e.dataTransfer.setData("application/x-modulo-node", item.key);
                    e.dataTransfer.effectAllowed = "copy";
                  }}
                  className={cn(
                    "flex h-[26px] cursor-grab items-center rounded-md px-2 text-[11.5px] text-fg/85 hover:bg-white/[0.06]",
                    item.createElement && "text-fg-muted",
                  )}
                >
                  <span className="truncate">{item.label}</span>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
