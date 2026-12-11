"use client";
import { clsx } from "clsx";
import { Loader2, X, Search, Inbox, ChevronLeft, ChevronRight } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useRef, useState, forwardRef, type ReactNode, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes, type ButtonHTMLAttributes } from "react";
import { createPortal } from "react-dom";

export { clsx as cx };

/* ---------- Button ---------- */
type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger" | "gold" | "outline";
  size?: "sm" | "md" | "lg" | "icon";
  loading?: boolean;
  icon?: ReactNode;
};
export const Button = forwardRef<HTMLButtonElement, BtnProps>(function Button({ variant = "primary", size = "md", loading, icon, className, children, disabled, ...rest }, ref) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={clsx(
        "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-xl font-medium transition active:scale-[.98] disabled:pointer-events-none disabled:opacity-55",
        size === "sm" && "h-9 px-3 text-[13px]",
        size === "md" && "h-11 px-4 text-[14px]",
        size === "lg" && "h-12 px-6 text-[15px]",
        size === "icon" && "h-10 w-10",
        variant === "primary" && "bg-brand-700 text-white shadow-sm hover:bg-brand-800",
        variant === "gold" && "bg-gradient-to-b from-gold-300 to-gold-500 text-brand-900 shadow-sm hover:from-gold-400 hover:to-gold-500",
        variant === "secondary" && "bg-cream-200 text-ink-900 hover:bg-cream-300",
        variant === "outline" && "border border-cream-300 bg-white text-ink-900 hover:border-brand-300 hover:bg-brand-50",
        variant === "ghost" && "text-ink-700 hover:bg-cream-200",
        variant === "danger" && "bg-red-600 text-white hover:bg-red-700",
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : icon}
      {children}
    </button>
  );
});

/* ---------- Form fields ---------- */
export function Field({ label, hint, error, children, className, required }: { label?: ReactNode; hint?: ReactNode; error?: string; children: ReactNode; className?: string; required?: boolean }) {
  return (
    <label className={clsx("block", className)}>
      {label && <span className="label">{label}{required && <span className="text-brand-600"> *</span>}</span>}
      {children}
      {error ? <span className="mt-1 block text-xs text-red-600">{error}</span> : hint ? <span className="mt-1 block text-xs text-ink-500">{hint}</span> : null}
    </label>
  );
}
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...p }, ref) {
  return <input ref={ref} className={clsx("input", className)} {...p} />;
});
export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...p }, ref) {
  return <select ref={ref} className={clsx("input appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2212%22 height=%2212%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%237a6a5b%22 stroke-width=%222.5%22><path d=%22m6 9 6 6 6-6%22/></svg>')] bg-[right_0.9rem_center] bg-no-repeat pr-9", className)} {...p}>{children}</select>;
});
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...p }, ref) {
  return <textarea ref={ref} className={clsx("input min-h-[84px]", className)} {...p} />;
});
export function Toggle({ checked, onChange, label, description }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; description?: ReactNode }) {
  return (
    <button type="button" onClick={() => onChange(!checked)} className="flex w-full items-start gap-3 text-left">
      <span className={clsx("mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition", checked ? "bg-brand-700" : "bg-cream-300")}>
        <span className={clsx("h-5 w-5 rounded-full bg-white shadow transition", checked && "translate-x-5")} />
      </span>
      {(label || description) && <span><span className="block text-sm font-medium text-ink-900">{label}</span>{description && <span className="block text-xs text-ink-500">{description}</span>}</span>}
    </button>
  );
}
export function SearchInput({ value, onChange, placeholder = "Search…", className, autoFocus }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string; autoFocus?: boolean }) {
  return (
    <div className={clsx("relative", className)}>
      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
      <input autoFocus={autoFocus} className="input pl-10" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      {value && <button type="button" onClick={() => onChange("")} className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-ink-400 hover:bg-cream-200"><X className="h-4 w-4" /></button>}
    </div>
  );
}
export function Segmented<T extends string>({ value, onChange, options, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; className?: string }) {
  return (
    <div className={clsx("inline-flex rounded-xl bg-cream-200 p-1", className)}>
      {options.map((o) => (
        <button key={o.value} type="button" onClick={() => onChange(o.value)}
          className={clsx("flex-1 rounded-lg px-3 py-1.5 text-[13px] font-medium transition", value === o.value ? "bg-white text-brand-800 shadow-sm" : "text-ink-500 hover:text-ink-900")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ---------- Display ---------- */
export function Card({ className, children, title, actions, padded = true }: { className?: string; children: ReactNode; title?: ReactNode; actions?: ReactNode; padded?: boolean }) {
  return (
    <section className={clsx("card min-w-0", className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-cream-200 px-4 py-3.5 sm:px-5">
          <h3 className="font-semibold text-ink-900">{title}</h3>
          <div className="flex items-center gap-2">{actions}</div>
        </header>
      )}
      <div className={clsx(padded && "p-4 sm:p-5")}>{children}</div>
    </section>
  );
}
const badgeTones = {
  gray: "bg-cream-200 text-ink-700", green: "bg-emerald-50 text-emerald-700 ring-emerald-200", red: "bg-red-50 text-red-700 ring-red-200",
  amber: "bg-amber-50 text-amber-800 ring-amber-200", brand: "bg-brand-50 text-brand-700 ring-brand-200", blue: "bg-sky-50 text-sky-700 ring-sky-200", gold: "bg-gold-50 text-gold-700 ring-gold-200",
};
export function Badge({ tone = "gray", children, className }: { tone?: keyof typeof badgeTones; children: ReactNode; className?: string }) {
  return <span className={clsx("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-medium ring-1 ring-inset ring-transparent", badgeTones[tone], className)}>{children}</span>;
}
export function PageHeader({ title, subtitle, actions, back }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; back?: string }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {back && <a href={back} className="mb-1 inline-flex items-center gap-1 text-[13px] text-ink-500 hover:text-brand-700"><ChevronLeft className="h-4 w-4" />Back</a>}
        <h1 className="font-display text-[28px] font-semibold leading-tight text-brand-800 sm:text-[32px]">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-ink-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
export function Stat({ label, value, hint, icon, tone = "brand" }: { label: string; value: ReactNode; hint?: ReactNode; icon?: ReactNode; tone?: "brand" | "gold" | "green" | "blue" }) {
  const t = { brand: "bg-brand-50 text-brand-700", gold: "bg-gold-50 text-gold-600", green: "bg-emerald-50 text-emerald-700", blue: "bg-sky-50 text-sky-700" }[tone];
  return (
    <div className="card flex min-w-0 flex-col items-start gap-2 p-3.5 sm:flex-row sm:gap-3 sm:p-4">
      {icon && <div className={clsx("grid h-9 w-9 shrink-0 place-items-center rounded-xl sm:h-10 sm:w-10", t)}>{icon}</div>}
      <div className="min-w-0 max-w-full">
        <div className="text-[11px] font-medium uppercase tracking-wide text-ink-500 sm:text-[12px]">{label}</div>
        <div className="mt-0.5 break-words text-lg font-semibold leading-tight text-ink-900 tabular-nums sm:text-2xl">{value}</div>
        {hint && <div className="mt-0.5 text-xs text-ink-500">{hint}</div>}
      </div>
    </div>
  );
}
export function Empty({ title = "Nothing here yet", text, action, icon }: { title?: string; text?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-cream-200 text-ink-400">{icon || <Inbox className="h-7 w-7" />}</div>
      <div className="font-medium text-ink-900">{title}</div>
      {text && <p className="mt-1 max-w-sm text-sm text-ink-500">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
export function Spinner({ className }: { className?: string }) { return <Loader2 className={clsx("h-5 w-5 animate-spin text-brand-600", className)} />; }
export function Loading({ text = "Loading…" }: { text?: string }) {
  return <div className="flex items-center justify-center gap-2 py-16 text-sm text-ink-500"><Spinner />{text}</div>;
}
export function Pager({ page, total, limit, onPage }: { page: number; total: number; limit: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / limit));
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-between gap-2 px-4 py-3 text-sm text-ink-500">
      <span>Page {page} of {pages} · {total} records</span>
      <div className="flex gap-1">
        <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft className="h-4 w-4" /></Button>
        <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => onPage(page + 1)}><ChevronRight className="h-4 w-4" /></Button>
      </div>
    </div>
  );
}

/* ---------- Modal (bottom sheet on phones) ---------- */
export function Modal({ open, onClose, title, children, footer, size = "md", dismissable = true }: {
  open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; footer?: ReactNode; size?: "sm" | "md" | "lg" | "xl" | "full"; dismissable?: boolean;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && dismissable) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", onKey); };
  }, [open, onClose, dismissable]);
  if (!open || !mounted) return null;
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-4">
      <div className="absolute inset-0 animate-fade-in bg-ink-900/45 backdrop-blur-[2px]" onClick={() => dismissable && onClose()} />
      <div className={clsx("relative flex max-h-[92dvh] w-full animate-slide-up flex-col rounded-t-3xl bg-white shadow-lift sm:rounded-2xl",
        size === "sm" && "sm:max-w-md", size === "md" && "sm:max-w-xl", size === "lg" && "sm:max-w-3xl", size === "xl" && "sm:max-w-5xl", size === "full" && "sm:max-w-[min(1200px,96vw)]")}>
        <div className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-cream-300 sm:hidden" />
        {title !== undefined && (
          <div className="flex items-center justify-between gap-3 border-b border-cream-200 px-5 py-3.5">
            <h2 className="text-lg font-semibold text-ink-900">{title}</h2>
            {dismissable && <button onClick={onClose} className="rounded-lg p-1.5 text-ink-500 hover:bg-cream-200" aria-label="Close"><X className="h-5 w-5" /></button>}
          </div>
        )}
        <div className="scrollbar-thin overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-cream-200 px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/* ---------- Toasts & confirm ---------- */
type Toast = { id: number; type: "success" | "error" | "info"; text: string };
const ToastCtx = createContext<{ toast: (text: string, type?: Toast["type"]) => void; confirm: (o: ConfirmOpts) => Promise<boolean>; prompt: (o: ConfirmOpts) => Promise<string | null> }>({ toast: () => {}, confirm: async () => false, prompt: async () => null });
type ConfirmOpts = { title: string; text?: ReactNode; confirmText?: string; danger?: boolean; input?: { label: string; placeholder?: string; required?: boolean } };

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [cf, setCf] = useState<(ConfirmOpts & { resolve: (v: boolean, value: string) => void }) | null>(null);
  const [inputVal, setInputVal] = useState("");
  const toast = useCallback((text: string, type: Toast["type"] = "success") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, type, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), type === "error" ? 6000 : 3500);
  }, []);
  const confirm = useCallback((o: ConfirmOpts) => new Promise<boolean>((resolve) => { setInputVal(""); setCf({ ...o, resolve: (v) => resolve(v) }); }), []);
  const prompt = useCallback((o: ConfirmOpts) => new Promise<string | null>((resolve) => { setInputVal(""); setCf({ ...o, resolve: (v, val) => resolve(v ? val : null) }); }), []);
  const close = (v: boolean) => { cf?.resolve(v, inputVal); setCf(null); };
  return (
    <ToastCtx.Provider value={{ toast, confirm, prompt }}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-[80] flex flex-col items-center gap-2 px-3 sm:bottom-5 sm:left-auto sm:right-5 sm:top-auto sm:items-end">
        {toasts.map((t) => (
          <div key={t.id} className={clsx("pointer-events-auto flex max-w-md animate-slide-up items-start gap-2 rounded-xl px-4 py-3 text-sm font-medium text-white shadow-lift",
            t.type === "success" && "bg-emerald-700", t.type === "error" && "bg-red-700", t.type === "info" && "bg-ink-900")}>
            {t.text}
          </div>
        ))}
      </div>
      <Modal open={!!cf} onClose={() => close(false)} title={cf?.title} size="sm"
        footer={<>
          <Button variant="ghost" onClick={() => close(false)}>Cancel</Button>
          <Button variant={cf?.danger ? "danger" : "primary"} disabled={!!cf?.input?.required && !inputVal.trim()} onClick={() => close(true)}>{cf?.confirmText || "Confirm"}</Button>
        </>}>
        {cf?.text && <div className="text-sm text-ink-700">{cf.text}</div>}
        {cf?.input && <Field label={cf.input.label} className="mt-3"><Input autoFocus value={inputVal} placeholder={cf.input.placeholder} onChange={(e) => setInputVal(e.target.value)} /></Field>}
      </Modal>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/* ---------- Debounce ---------- */
export function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

/* ---------- Responsive table: cards on phones ---------- */
export function DataTable<T>({ rows, columns, onRowClick, empty, rowKey, mobile }: {
  rows: T[]; rowKey: (r: T) => string;
  columns: { key: string; header: ReactNode; cell: (r: T) => ReactNode; className?: string; hideOnMobile?: boolean }[];
  onRowClick?: (r: T) => void; empty?: ReactNode; mobile?: (r: T) => ReactNode;
}) {
  if (!rows.length) return <>{empty ?? <Empty />}</>;
  return (
    <>
      <div className={clsx("table-wrap", mobile && "hidden md:block")}>
        <table className="tbl">
          <thead><tr>{columns.map((c) => <th key={c.key} className={c.className}>{c.header}</th>)}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={rowKey(r)} onClick={() => onRowClick?.(r)} className={clsx(onRowClick && "cursor-pointer")}>
                {columns.map((c) => <td key={c.key} className={c.className}>{c.cell(r)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {mobile && (
        <ul className="divide-y divide-cream-200 md:hidden">
          {rows.map((r) => (
            <li key={rowKey(r)} onClick={() => onRowClick?.(r)} className={clsx("px-4 py-3", onRowClick && "cursor-pointer active:bg-cream-100")}>{mobile(r)}</li>
          ))}
        </ul>
      )}
    </>
  );
}

export function useClickOutside(cb: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) cb(); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [cb]);
  return ref;
}
