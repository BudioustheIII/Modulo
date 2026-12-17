import { forwardRef, useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { create } from "zustand";
import { Check, CircleAlert, CircleCheck, Info, X, type LucideIcon } from "lucide-react";
import { cn } from "./cn";
import { dismissToast, useToasts } from "./toast";

// ───────────────────────────── Buttons

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: LucideIcon;
  tip?: string;
  active?: boolean;
  size?: "sm" | "md";
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { icon: Icon, tip, active, size = "md", className, ...rest },
  ref,
) {
  const dim = size === "sm" ? "h-[22px] w-[22px]" : "h-[26px] w-[26px]";
  return (
    <button
      ref={ref}
      type="button"
      data-tip={tip}
      aria-label={tip}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-md text-fg-muted transition-colors",
        "hover:bg-white/[0.06] hover:text-fg disabled:pointer-events-none disabled:opacity-35",
        active && "bg-white/[0.08] text-fg",
        dim,
        className,
      )}
      {...rest}
    >
      <Icon size={size === "sm" ? 13 : 15} strokeWidth={1.6} />
    </button>
  );
});

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "subtle" | "ghost" | "danger";
  icon?: LucideIcon;
}

export function Button({ variant = "subtle", icon: Icon, className, children, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex h-[26px] shrink-0 items-center justify-center gap-1.5 rounded-md px-2.5 text-[11.5px] font-medium transition-colors",
        "disabled:pointer-events-none disabled:opacity-40",
        variant === "primary" && "bg-fg text-[#0b0b0b] hover:bg-white",
        variant === "subtle" && "border border-line bg-white/[0.05] text-fg hover:bg-white/[0.09]",
        variant === "ghost" && "text-fg-muted hover:bg-white/[0.06] hover:text-fg",
        variant === "danger" && "bg-danger/15 text-danger hover:bg-danger/25",
        className,
      )}
      {...rest}
    >
      {Icon && <Icon size={13} strokeWidth={1.7} />}
      {children}
    </button>
  );
}

// ───────────────────────────── Tooltips (one global host, driven by data-tip)

export function TooltipHost() {
  const [tip, setTip] = useState<{ text: string; x: number; y: number; below: boolean } | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let current: Element | null = null;
    const clear = () => {
      if (timer) clearTimeout(timer);
      timer = null;
      current = null;
      setTip(null);
    };
    const over = (e: PointerEvent) => {
      const el = (e.target as Element | null)?.closest?.("[data-tip]");
      if (el === current) return;
      clear();
      if (!el) return;
      const text = el.getAttribute("data-tip");
      if (!text) return;
      current = el;
      timer = setTimeout(() => {
        const r = el.getBoundingClientRect();
        const below = r.bottom + 34 < window.innerHeight;
        setTip({ text, x: r.left + r.width / 2, y: below ? r.bottom + 6 : r.top - 6, below });
      }, 480);
    };
    window.addEventListener("pointerover", over);
    window.addEventListener("pointerdown", clear, true);
    window.addEventListener("wheel", clear, true);
    return () => {
      window.removeEventListener("pointerover", over);
      window.removeEventListener("pointerdown", clear, true);
      window.removeEventListener("wheel", clear, true);
    };
  }, []);
  if (!tip) return null;
  return (
    <div
      className="glass-strong pointer-events-none fixed z-[1000] max-w-[260px] rounded-md px-2 py-1 text-[11px] text-fg"
      style={{ left: tip.x, top: tip.y, transform: `translate(-50%, ${tip.below ? "0" : "-100%"})` }}
    >
      {tip.text}
    </div>
  );
}

// ───────────────────────────── Toasts

export function Toaster() {
  const toasts = useToasts((s) => s.toasts);
  return (
    <div className="pointer-events-none fixed bottom-4 left-1/2 z-[900] flex -translate-x-1/2 flex-col items-center gap-2">
      {toasts.map((t) => {
        const Icon = t.kind === "error" ? CircleAlert : t.kind === "success" ? CircleCheck : Info;
        return (
          <div
            key={t.id}
            className="glass-strong pointer-events-auto flex max-w-[520px] items-center gap-2 rounded-lg py-1.5 pl-2.5 pr-1.5 text-[11.5px]"
          >
            <Icon size={14} className={cn(t.kind === "error" ? "text-danger" : t.kind === "success" ? "text-success" : "text-fg-muted")} />
            <span className="min-w-0 flex-1 select-text">{t.message}</span>
            {t.action && (
              <Button variant="ghost" className="h-[22px]" onClick={() => (t.action!.run(), dismissToast(t.id))}>
                {t.action.label}
              </Button>
            )}
            <IconButton icon={X} size="sm" onClick={() => dismissToast(t.id)} />
          </div>
        );
      })}
    </div>
  );
}

// ───────────────────────────── Menus

export interface MenuItem {
  label?: string;
  icon?: LucideIcon;
  shortcut?: string;
  onSelect?: () => void;
  disabled?: boolean;
  danger?: boolean;
  checked?: boolean;
  separator?: boolean;
  heading?: string;
}

interface MenuState {
  menu: { x: number; y: number; items: MenuItem[]; minWidth?: number } | null;
}

export const useMenu = create<MenuState>(() => ({ menu: null }));

export function openMenu(x: number, y: number, items: MenuItem[], minWidth?: number) {
  useMenu.setState({ menu: { x, y, items, minWidth } });
}

export function openMenuBelow(el: HTMLElement, items: MenuItem[], minWidth = 200) {
  const r = el.getBoundingClientRect();
  openMenu(r.left, r.bottom + 4, items, minWidth);
}

export function closeMenu() {
  useMenu.setState({ menu: null });
}

export function MenuHost() {
  const menu = useMenu((s) => s.menu);
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);

  useLayoutEffect(() => {
    if (!menu || !ref.current) return setPos(null);
    const r = ref.current.getBoundingClientRect();
    setPos({
      x: Math.max(6, Math.min(menu.x, window.innerWidth - r.width - 6)),
      y: Math.max(6, Math.min(menu.y, window.innerHeight - r.height - 6)),
    });
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    const down = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) closeMenu();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        closeMenu();
      }
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("keydown", key, true);
    window.addEventListener("blur", closeMenu);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("blur", closeMenu);
    };
  }, [menu]);

  if (!menu) return null;
  return (
    <div
      ref={ref}
      role="menu"
      className="glass-strong fixed z-[950] rounded-lg p-1 text-[11.5px]"
      style={{ left: pos?.x ?? menu.x, top: pos?.y ?? menu.y, minWidth: menu.minWidth ?? 190, visibility: pos ? "visible" : "hidden" }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {menu.items.map((item, i) => {
        if (item.separator) return <div key={i} className="divider-h mx-1 my-1" />;
        if (item.heading)
          return (
            <div key={i} className="px-2 pb-0.5 pt-1.5 text-[10px] font-semibold uppercase tracking-wider text-fg-faint">
              {item.heading}
            </div>
          );
        const Icon = item.icon;
        return (
          <button
            key={i}
            type="button"
            role="menuitem"
            disabled={item.disabled}
            className={cn(
              "flex h-[26px] w-full items-center gap-2 rounded-md px-2 text-left transition-colors",
              "hover:bg-white/[0.07] disabled:pointer-events-none disabled:opacity-35",
              item.danger ? "text-danger" : "text-fg",
            )}
            onClick={() => {
              closeMenu();
              item.onSelect?.();
            }}
          >
            <span className="flex w-4 justify-center text-fg-muted">
              {item.checked !== undefined ? item.checked && <Check size={13} /> : Icon && <Icon size={13} strokeWidth={1.7} />}
            </span>
            <span className="flex-1 truncate">{item.label}</span>
            {item.shortcut && <span className="kbd pl-4">{item.shortcut}</span>}
          </button>
        );
      })}
    </div>
  );
}

// ───────────────────────────── Modal

export function Modal({
  title,
  onClose,
  children,
  footer,
  width = 440,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
}) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-[800] flex items-center justify-center bg-black/45 backdrop-blur-[3px]"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="glass-strong flex max-h-[86vh] flex-col rounded-[10px]" style={{ width }}>
        <div className="flex h-10 shrink-0 items-center justify-between border-b border-line pl-4 pr-2">
          <span className="text-[12.5px] font-medium">{title}</span>
          <IconButton icon={X} tip="Close" onClick={onClose} />
        </div>
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
        {footer && <div className="flex shrink-0 items-center justify-end gap-2 border-t border-line px-4 py-2.5">{footer}</div>}
      </div>
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <span className="kbd rounded border border-line px-1 py-px">{children}</span>;
}
