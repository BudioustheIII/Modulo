/**
 * Compact property controls in the style of desktop creative tools:
 * scrubbable numbers, length + unit fields, colors, selects, segmented groups.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, X, type LucideIcon } from "lucide-react";
import { cn } from "./cn";

export interface GestureProps {
  /** Called when a drag gesture starts / ends, so the edit is one undo step. */
  onGestureStart?: () => void;
  onGestureEnd?: () => void;
}

function evalMath(s: string): number | undefined {
  const t = s.trim();
  if (!t) return undefined;
  const direct = Number(t);
  if (Number.isFinite(direct)) return direct;
  if (!/^[\d+\-*/().\s]+$/.test(t)) return undefined;
  try {
    const v = Function(`"use strict"; return (${t});`)() as unknown;
    return typeof v === "number" && Number.isFinite(v) ? v : undefined;
  } catch {
    return undefined;
  }
}

const fmt = (v: number | undefined, step = 1) => {
  if (v === undefined || Number.isNaN(v)) return "";
  const decimals = step < 1 ? Math.min(3, String(step).split(".")[1]?.length ?? 2) : 0;
  return String(Number(v.toFixed(Math.max(decimals, Number.isInteger(v) ? 0 : 2))));
};

// ───────────────────────────── Number

export interface NumberFieldProps extends GestureProps {
  value: number | undefined;
  onChange: (v: number | undefined, transient?: boolean) => void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  placeholder?: string;
  /** Scrub handle shown at the left: a short label or an icon. */
  label?: string;
  icon?: LucideIcon;
  disabled?: boolean;
  className?: string;
  tip?: string;
}

export function NumberField({
  value,
  onChange,
  min,
  max,
  step = 1,
  unit,
  placeholder,
  label,
  icon: Icon,
  disabled,
  className,
  tip,
  onGestureStart,
  onGestureEnd,
}: NumberFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const clamp = (v: number) => Math.max(min ?? -Infinity, Math.min(max ?? Infinity, v));

  const commitDraft = () => {
    if (draft === null) return;
    const v = evalMath(draft);
    setDraft(null);
    if (draft.trim() === "") onChange(undefined);
    else if (v !== undefined) onChange(clamp(v));
  };

  const startScrub = (e: React.PointerEvent) => {
    if (disabled || e.button !== 0) return;
    e.preventDefault();
    const startX = e.clientX;
    const start = value ?? 0;
    let moved = false;
    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      if (!moved && Math.abs(dx) < 2) return;
      if (!moved) {
        moved = true;
        onGestureStart?.();
        document.body.style.cursor = "ew-resize";
      }
      const mult = ev.shiftKey ? 10 : ev.altKey ? 0.1 : 1;
      const next = clamp(Math.round((start + dx * step * mult) / (step * (ev.altKey ? 0.1 : 1))) * step * (ev.altKey ? 0.1 : 1));
      onChange(Number(next.toFixed(4)), true);
    };
    const up = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", up);
      document.body.style.cursor = "";
      if (moved) onGestureEnd?.();
      else inputRef.current?.focus();
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", up);
  };

  return (
    <div
      data-tip={tip}
      className={cn("field flex items-center gap-1 pl-0 pr-1.5", disabled && "pointer-events-none opacity-45", className)}
    >
      {(label || Icon) && (
        <span
          onPointerDown={startScrub}
          className="flex h-full min-w-[18px] cursor-ew-resize items-center justify-center pl-1.5 text-[10.5px] text-fg-faint hover:text-fg-muted"
        >
          {Icon ? <Icon size={11} strokeWidth={1.8} /> : label}
        </span>
      )}
      <input
        ref={inputRef}
        className={cn("h-full w-full min-w-0 bg-transparent text-[11px] tabular-nums outline-none", !(label || Icon) && "pl-1.5")}
        value={draft ?? fmt(value, step)}
        placeholder={placeholder}
        disabled={disabled}
        onFocus={(e) => {
          setDraft(fmt(value, step));
          requestAnimationFrame(() => e.target.select());
        }}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commitDraft}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            commitDraft();
            (e.target as HTMLInputElement).blur();
          } else if (e.key === "Escape") {
            setDraft(null);
            (e.target as HTMLInputElement).blur();
          } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            const d = (e.key === "ArrowUp" ? 1 : -1) * step * (e.shiftKey ? 10 : 1);
            const next = clamp((evalMath(draft ?? "") ?? value ?? 0) + d);
            setDraft(fmt(next, step));
            onChange(Number(next.toFixed(4)));
          }
          e.stopPropagation();
        }}
      />
      {unit && <span className="text-[10px] text-fg-faint">{unit}</span>}
    </div>
  );
}

// ───────────────────────────── Length (number + unit)

const UNITS = ["px", "%", "vw", "vh", "auto", "fit"] as const;

function parseLength(v: string | undefined): { num?: number; unit: string } {
  if (!v) return { unit: "px" };
  if (v === "auto") return { unit: "auto" };
  if (v === "fit-content") return { unit: "fit" };
  const m = /^(-?[\d.]+)(px|%|vw|vh)?$/.exec(v.trim());
  if (!m) return { unit: "px" };
  return { num: parseFloat(m[1]), unit: m[2] ?? "px" };
}

export interface LengthFieldProps extends GestureProps {
  value: string | undefined;
  onChange: (v: string | undefined, transient?: boolean) => void;
  label?: string;
  placeholder?: string;
  disabled?: boolean;
  tip?: string;
  units?: readonly string[];
}

export function LengthField({ value, onChange, label, placeholder = "Auto", disabled, tip, units = UNITS, ...gesture }: LengthFieldProps) {
  const { num, unit } = parseLength(value);
  const keyword = unit === "auto" || unit === "fit";
  return (
    <div className={cn("flex min-w-0 items-center", disabled && "pointer-events-none opacity-45")} data-tip={tip}>
      <NumberField
        className="min-w-0 flex-1 rounded-r-none"
        value={keyword ? undefined : num}
        placeholder={keyword ? (unit === "auto" ? "Auto" : "Fit") : value === undefined ? placeholder : ""}
        label={label}
        onChange={(v, t) => onChange(v === undefined ? undefined : `${v}${keyword ? "px" : unit}`, t)}
        {...gesture}
      />
      <div className="field relative flex w-[38px] shrink-0 items-center rounded-l-none border-l border-l-line px-0">
        <select
          className="h-full w-full cursor-default appearance-none bg-transparent pl-1.5 text-[10px] text-fg-muted outline-none"
          value={value === undefined ? "" : unit}
          onChange={(e) => {
            const u = e.target.value;
            if (u === "auto") onChange("auto");
            else if (u === "fit") onChange("fit-content");
            else if (u === "") onChange(undefined);
            else onChange(`${num ?? (u === "%" ? 100 : u === "px" ? 100 : 50)}${u}`);
          }}
        >
          <option value="">—</option>
          {units.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

// ───────────────────────────── Text

export function TextField({
  value,
  onChange,
  placeholder,
  live,
  className,
  mono,
  disabled,
}: {
  value: string | undefined;
  onChange: (v: string) => void;
  placeholder?: string;
  /** Update on every keystroke instead of on commit. */
  live?: boolean;
  className?: string;
  mono?: boolean;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = live ? value ?? "" : draft ?? value ?? "";
  return (
    <input
      className={cn("field w-full", mono && "font-mono text-[10.5px]", className)}
      value={shown}
      placeholder={placeholder}
      disabled={disabled}
      spellCheck={false}
      onFocus={() => !live && setDraft(value ?? "")}
      onChange={(e) => (live ? onChange(e.target.value) : setDraft(e.target.value))}
      onBlur={() => {
        if (!live && draft !== null && draft !== (value ?? "")) onChange(draft);
        setDraft(null);
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") {
          setDraft(null);
          setTimeout(() => (e.target as HTMLInputElement).blur());
        }
      }}
    />
  );
}

export function TextArea({
  value,
  onChange,
  placeholder,
  rows = 4,
  mono,
}: {
  value: string | undefined;
  onChange: (v: string) => void;
  placeholder?: string;
  rows?: number;
  mono?: boolean;
}) {
  return (
    <textarea
      className={cn("field scroll-thin h-auto w-full resize-y py-1.5 leading-[1.45]", mono && "font-mono text-[10.5px]")}
      rows={rows}
      value={value ?? ""}
      placeholder={placeholder}
      spellCheck={false}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => e.stopPropagation()}
    />
  );
}

// ───────────────────────────── Color

export function toHex6(c: string | undefined): string {
  if (!c) return "#000000";
  const s = c.trim();
  if (/^#[\da-f]{6}$/i.test(s)) return s.toLowerCase();
  if (/^#[\da-f]{3}$/i.test(s))
    return (
      "#" +
      s
        .slice(1)
        .split("")
        .map((ch) => ch + ch)
        .join("")
    ).toLowerCase();
  const m = /rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(s);
  if (m) return "#" + [m[1], m[2], m[3]].map((x) => Math.min(255, +x).toString(16).padStart(2, "0")).join("");
  return "#000000";
}

export function ColorField({
  value,
  onChange,
  allowClear = true,
  disabled,
  placeholder = "None",
  ...gesture
}: {
  value: string | undefined;
  onChange: (v: string | undefined, transient?: boolean) => void;
  allowClear?: boolean;
  disabled?: boolean;
  placeholder?: string;
} & GestureProps) {
  const picker = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const gestureOpen = useRef(false);
  useEffect(() => {
    const el = picker.current;
    if (!el) return;
    // The native picker fires `input` continuously and `change` on close.
    const done = () => {
      if (gestureOpen.current) {
        gestureOpen.current = false;
        gesture.onGestureEnd?.();
      }
    };
    el.addEventListener("change", done);
    return () => el.removeEventListener("change", done);
  });
  return (
    <div className={cn("field flex items-center gap-1.5 pl-1 pr-1", disabled && "pointer-events-none opacity-45")}>
      <button
        type="button"
        className="relative h-4 w-4 shrink-0 overflow-hidden rounded-[3px] border border-white/15"
        style={{
          backgroundImage:
            "linear-gradient(45deg,#444 25%,transparent 25%),linear-gradient(-45deg,#444 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#444 75%),linear-gradient(-45deg,transparent 75%,#444 75%)",
          backgroundSize: "6px 6px",
          backgroundPosition: "0 0,0 3px,3px -3px,-3px 0",
        }}
        onClick={() => picker.current?.click()}
      >
        <span className="absolute inset-0" style={{ background: value ?? "transparent" }} />
        <input
          ref={picker}
          type="color"
          tabIndex={-1}
          className="pointer-events-none absolute inset-0 opacity-0"
          value={toHex6(value)}
          onInput={(e) => {
            if (!gestureOpen.current) {
              gestureOpen.current = true;
              gesture.onGestureStart?.();
            }
            onChange((e.target as HTMLInputElement).value, true);
          }}
          onChange={() => {}}
        />
      </button>
      <input
        className="h-full min-w-0 flex-1 bg-transparent font-mono text-[10.5px] uppercase outline-none placeholder:normal-case placeholder:text-fg-faint"
        value={draft ?? value ?? ""}
        placeholder={placeholder}
        spellCheck={false}
        onFocus={() => setDraft(value ?? "")}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          if (draft !== null) {
            const v = draft.trim();
            const normalized = /^[\da-f]{3}([\da-f]{3})?$/i.test(v) ? `#${v}` : v;
            if (normalized !== (value ?? "")) onChange(normalized || undefined);
          }
          setDraft(null);
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        }}
      />
      {allowClear && value && (
        <button type="button" className="text-fg-faint hover:text-fg" onClick={() => onChange(undefined)} aria-label="Clear color">
          <X size={11} />
        </button>
      )}
    </div>
  );
}

// ───────────────────────────── Select

export function SelectField<T extends string>({
  value,
  options,
  onChange,
  placeholder,
  disabled,
  className,
}: {
  value: T | undefined | "";
  options: { value: T; label: string }[];
  onChange: (v: T | undefined) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("field relative flex items-center px-0", disabled && "pointer-events-none opacity-45", className)}>
      <select
        className="h-full w-full min-w-0 cursor-default appearance-none truncate bg-transparent pl-1.5 pr-5 text-[11px] outline-none"
        value={value ?? ""}
        disabled={disabled}
        onChange={(e) => onChange((e.target.value || undefined) as T | undefined)}
      >
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown size={11} className="pointer-events-none absolute right-1.5 text-fg-faint" />
    </div>
  );
}

// ───────────────────────────── Segmented

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  className,
}: {
  value: T | undefined;
  options: { value: T; label?: string; icon?: LucideIcon; tip?: string }[];
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div className={cn("flex h-6 items-center gap-px rounded-sm bg-field p-px", className)}>
      {options.map((o) => {
        const Icon = o.icon;
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            data-tip={o.tip}
            className={cn(
              "flex h-full flex-1 items-center justify-center rounded-[3px] px-1.5 text-[10.5px] transition-colors",
              active ? "bg-white/[0.11] text-fg shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]" : "text-fg-muted hover:text-fg",
            )}
            onClick={() => onChange(o.value)}
          >
            {Icon ? <Icon size={13} strokeWidth={1.6} /> : o.label}
          </button>
        );
      })}
    </div>
  );
}

// ───────────────────────────── Toggle

export function Toggle({ value, onChange, disabled }: { value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={value}
      disabled={disabled}
      onClick={() => onChange(!value)}
      className={cn(
        "relative h-[15px] w-[26px] shrink-0 rounded-full transition-colors disabled:opacity-40",
        value ? "bg-accent" : "bg-white/[0.14]",
      )}
    >
      <span
        className={cn(
          "absolute top-[2px] h-[11px] w-[11px] rounded-full bg-white shadow transition-transform",
          value ? "translate-x-[13px]" : "translate-x-[2px]",
        )}
      />
    </button>
  );
}

// ───────────────────────────── Layout helpers

export function Field({
  label,
  children,
  indicator,
  onReset,
  driven,
}: {
  label: string;
  children: ReactNode;
  /** Value is overridden on the current breakpoint / state. */
  indicator?: boolean;
  onReset?: () => void;
  /** Value is driven by the node graph. */
  driven?: boolean;
}) {
  return (
    <div className="grid min-h-[26px] grid-cols-[72px_minmax(0,1fr)] items-center gap-2">
      <span
        className={cn("label flex items-center gap-1 truncate", driven && "text-[#b8a6ec]")}
        data-tip={driven ? "Driven by the node graph" : indicator ? "Overridden here — click the dot to reset" : undefined}
      >
        {indicator && (
          <button type="button" onClick={onReset} className="h-[6px] w-[6px] shrink-0 rounded-full bg-accent hover:ring-2 hover:ring-accent/30" />
        )}
        {driven && <span className="h-[6px] w-[6px] shrink-0 rotate-45 rounded-[1px] bg-[#a48be0]" />}
        <span className="truncate">{label}</span>
      </span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function Section({
  title,
  children,
  actions,
  defaultOpen = true,
  id,
}: {
  title: string;
  children: ReactNode;
  actions?: ReactNode;
  defaultOpen?: boolean;
  id?: string;
}) {
  const key = `modulo.section.${id ?? title}`;
  const [open, setOpen] = useState(() => {
    const v = sessionStorage.getItem(key);
    return v === null ? defaultOpen : v === "1";
  });
  return (
    <div className="border-b border-line">
      <div className="flex h-8 items-center justify-between pl-3 pr-2">
        <button
          type="button"
          className="flex h-full flex-1 items-center gap-1 text-left"
          onClick={() => {
            sessionStorage.setItem(key, open ? "0" : "1");
            setOpen(!open);
          }}
        >
          <ChevronDown size={11} className={cn("text-fg-faint transition-transform", !open && "-rotate-90")} />
          <span className="section-title">{title}</span>
        </button>
        {actions && <div className="flex items-center gap-0.5">{actions}</div>}
      </div>
      {open && <div className="flex flex-col gap-1.5 px-3 pb-3">{children}</div>}
    </div>
  );
}
