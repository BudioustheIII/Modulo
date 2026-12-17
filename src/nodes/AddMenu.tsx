import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import { CATEGORY_META, CATEGORY_ORDER } from "@/core/graph/types";
import { cn } from "@/ui/cn";
import { searchCatalog, type CatalogEntry } from "./catalog";

/** Blender-style Shift+A menu: search plus categorized node list. */
export function AddMenu({ x, y, onPick, onClose }: { x: number; y: number; onPick: (e: CatalogEntry) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState({ x, y });
  const ref = useRef<HTMLDivElement>(null);
  const results = useMemo(() => searchCatalog(query), [query]);

  useLayoutEffect(() => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    setPos({ x: Math.min(x, window.innerWidth - r.width - 8), y: Math.min(y, window.innerHeight - r.height - 8) });
  }, [x, y]);

  useEffect(() => {
    const down = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && onClose();
    window.addEventListener("pointerdown", down, true);
    return () => window.removeEventListener("pointerdown", down, true);
  }, [onClose]);

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    ref.current?.querySelector(`[data-idx="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const grouped = query
    ? [{ cat: null, items: results }]
    : CATEGORY_ORDER.map((cat) => ({ cat, items: results.filter((r) => r.category === cat) }));
  let idx = -1;

  return (
    <div
      ref={ref}
      className="glass-strong fixed z-[960] flex w-[260px] flex-col rounded-lg"
      style={{ left: pos.x, top: pos.y, maxHeight: 420 }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="flex items-center gap-2 border-b border-line px-2.5 py-2">
        <Search size={13} className="text-fg-faint" />
        <input
          autoFocus
          className="w-full bg-transparent text-[12px] outline-none placeholder:text-fg-faint"
          placeholder="Add node…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Escape") onClose();
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(results.length - 1, a + 1));
            }
            if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(0, a - 1));
            }
            if (e.key === "Enter" && results[active]) onPick(orderedResults(grouped)[active]);
          }}
        />
      </div>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-1">
        {grouped.map(({ cat, items }) =>
          items.length ? (
            <div key={cat ?? "all"}>
              {cat && (
                <div className="flex items-center gap-1.5 px-2 pb-0.5 pt-2 text-[10px] font-semibold uppercase tracking-wider text-fg-faint">
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: CATEGORY_META[cat].color }} />
                  {CATEGORY_META[cat].label}
                </div>
              )}
              {items.map((item) => {
                idx++;
                const i = idx;
                return (
                  <button
                    key={item.key}
                    type="button"
                    data-idx={i}
                    data-tip={item.description}
                    onPointerEnter={() => setActive(i)}
                    onClick={() => onPick(item)}
                    className={cn("flex h-[26px] w-full items-center gap-2 rounded-md px-2 text-left text-[11.5px]", i === active ? "bg-white/[0.08] text-fg" : "text-fg/85")}
                  >
                    {!cat && <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: CATEGORY_META[item.category].color }} />}
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          ) : null,
        )}
        {!results.length && <div className="px-2 py-3 text-[11px] text-fg-faint">No matching nodes</div>}
      </div>
    </div>
  );
}

function orderedResults(groups: { items: CatalogEntry[] }[]): CatalogEntry[] {
  return groups.flatMap((g) => g.items);
}
