"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import { clsx } from "clsx";
import { Check, Pause, Play, X } from "lucide-react";
import { Badge, Button, Input, useDebounced, useToast } from "@/components/ui";
import { useSession } from "@/components/session";
import { api, useApi } from "@/lib/client";
import { fmtDate } from "@/lib/format";

export type Chip = { _id: string; label: string };

export const STATUS_TONE: Record<string, "amber" | "green" | "red" | "gray"> = { pending: "amber", approved: "green", rejected: "red", paused: "gray" };
export const STATUS_LABEL: Record<string, string> = { pending: "Waiting for admin", approved: "Approved", rejected: "Rejected", paused: "Paused" };

/** Status + live / expired / upcoming indicator */
export function OfferStatus({ r }: { r: any }) {
  const now = Date.now();
  const live = r.status === "approved" && (!r.validFrom || new Date(r.validFrom).getTime() <= now) && (!r.validTo || new Date(r.validTo).getTime() >= now);
  const expired = r.validTo && new Date(r.validTo).getTime() < now;
  return (
    <div className="flex flex-col items-start gap-1">
      <Badge tone={STATUS_TONE[r.status || "approved"]}>{STATUS_LABEL[r.status || "approved"]}</Badge>
      {r.status === "approved" && <span className={clsx("text-[11px]", live ? "text-emerald-700" : "text-ink-500")}>{live ? "● Live now" : expired ? "Expired" : "Starts " + fmtDate(r.validFrom)}</span>}
      {r.status === "rejected" && r.decisionNote && <span className="text-[11px] text-red-700">{r.decisionNote}</span>}
    </div>
  );
}

/** Admin-only approve / reject / pause / resume buttons */
export function Decide({ kind, r, onDone, compact }: { kind: "discount" | "gift" | "promo"; r: any; onDone: () => void; compact?: boolean }) {
  const { can } = useSession();
  const { toast, prompt } = useToast();
  const [busy, setBusy] = useState("");
  if (!can("offers.approve")) return null;
  const st = r.status || "approved";
  async function go(action: string) {
    let note = "";
    if (action === "reject") { const n = await prompt({ title: `Reject “${r.name || r.code}”?`, input: { label: "Reason", required: true }, danger: true, confirmText: "Reject" }); if (n === null) return; note = n; }
    setBusy(action);
    try { await api("/api/offers/decide", { body: { kind, id: r._id, action, note } }); toast({ approve: "Approved – now active", reject: "Rejected", pause: "Paused", resume: "Resumed" }[action] || "Done"); onDone(); }
    catch (e) { toast((e as Error).message, "error"); } finally { setBusy(""); }
  }
  const stop = (e: React.MouseEvent) => e.stopPropagation();
  return (
    <div className="flex flex-wrap gap-1.5" onClick={stop}>
      {(st === "pending" || st === "rejected") && <Button size="sm" loading={busy === "approve"} onClick={() => go("approve")} icon={<Check className="h-3.5 w-3.5" />}>Approve</Button>}
      {st === "pending" && <Button size="sm" variant="outline" loading={busy === "reject"} onClick={() => go("reject")} icon={<X className="h-3.5 w-3.5" />}>{compact ? "" : "Reject"}</Button>}
      {st === "approved" && <Button size="sm" variant="ghost" loading={busy === "pause"} onClick={() => go("pause")} icon={<Pause className="h-3.5 w-3.5" />}>Pause</Button>}
      {st === "paused" && <Button size="sm" variant="outline" loading={busy === "resume"} onClick={() => go("resume")} icon={<Play className="h-3.5 w-3.5" />}>Resume</Button>}
    </div>
  );
}

/** Multi-select with search: products, customers or gift items */
export function SearchPicker({ value, onChange, source, placeholder }: { value: Chip[]; onChange: (v: Chip[]) => void; source: "products" | "customers" | "gifts"; placeholder: string }) {
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const url = dq.length < 2 ? null : source === "customers" ? `/api/customers?q=${encodeURIComponent(dq)}` : `/api/products?q=${encodeURIComponent(dq)}&limit=10&kind=${source === "gifts" ? "gift" : "regular"}`;
  const { data } = useApi<any>(url);
  const results: Chip[] = !data ? [] : source === "customers"
    ? (data.customers || []).map((c: any) => ({ _id: c._id, label: `${c.name} · ${c.phone}` }))
    : source === "gifts"
      ? (data.products || []).flatMap((p: any) => p.variants.filter((v: any) => v.active !== false).map((v: any) => ({ _id: v._id, label: `${p.name}${Object.values(v.attrs || {}).filter(Boolean).length ? ` (${Object.values(v.attrs).filter(Boolean).join(" / ")})` : ""} · ${v.barcode} · stock ${v.stock}` })))
      : (data.products || []).map((p: any) => ({ _id: p._id, label: `${p.name}${p.brand ? ` · ${p.brand}` : ""}${p.articleNo ? ` · ${p.articleNo}` : ""}` }));
  const has = (id: string) => value.some((v) => v._id === id);
  return (
    <div>
      {value.length > 0 && <div className="mb-2 flex flex-wrap gap-1.5">{value.map((v) => (
        <span key={v._id} className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2.5 py-1 text-xs text-brand-800 ring-1 ring-brand-200">{v.label}
          <button type="button" onClick={() => onChange(value.filter((x) => x._id !== v._id))} aria-label="Remove"><X className="h-3 w-3" /></button></span>
      ))}</div>}
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} />
      {results.length > 0 && (
        <div className="mt-1 max-h-48 overflow-y-auto rounded-xl border border-cream-300 bg-white">
          {results.map((r) => (
            <button key={r._id} type="button" disabled={has(r._id)} onClick={() => { onChange([...value, r]); setQ(""); }}
              className="block w-full px-3 py-2 text-left text-sm hover:bg-cream-100 disabled:opacity-50">{has(r._id) ? "✓ " : "+ "}{r.label}</button>
          ))}
        </div>
      )}
      {dq.length >= 2 && data && !results.length && <p className="mt-1 text-xs text-ink-500">{source === "gifts" ? "No gift items found. Create a product with item type “Gift item”." : "Nothing found"}</p>}
    </div>
  );
}

/** Applies to: all items / chosen items / brands / categories */
export function ScopeEditor({ v, set }: { v: any; set: (patch: any) => void }) {
  const { data: cats } = useApi<any>("/api/categories");
  const { data: br } = useApi<any>("/api/products?brands=1");
  const [brand, setBrand] = useState("");
  const brands: string[] = v.brands || [];
  const opts = [{ value: "all", label: "All items" }, { value: "products", label: "Chosen items" }, { value: "brands", label: "Brand-wise" }, { value: "categories", label: "Category-wise" }];
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">{opts.map((o) => (
        <button key={o.value} type="button" onClick={() => set({ scope: o.value })} className={clsx("rounded-full border px-3 py-1.5 text-sm", v.scope === o.value ? "border-brand-700 bg-brand-700 text-white" : "border-cream-300 bg-white")}>{o.label}</button>
      ))}</div>
      {v.scope === "products" && <SearchPicker source="products" value={v.productChips || []} onChange={(c) => set({ productChips: c })} placeholder="Search items by name, article no. or barcode" />}
      {v.scope === "categories" && (
        <div className="flex flex-wrap gap-1.5">{(cats?.categories || []).filter((c: any) => c.active !== false).map((c: any) => {
          const on = (v.categories || []).includes(c._id);
          return <button key={c._id} type="button" onClick={() => set({ categories: on ? v.categories.filter((x: string) => x !== c._id) : [...(v.categories || []), c._id] })}
            className={clsx("rounded-full border px-3 py-1 text-sm", on ? "border-brand-600 bg-brand-50 text-brand-800" : "border-cream-300", c.parent && "text-xs")}>{c.parent ? "› " : ""}{c.name}</button>;
        })}</div>
      )}
      {v.scope === "brands" && (
        <div>
          <div className="mb-2 flex flex-wrap gap-1.5">{[...new Set([...(br?.brands || []), ...brands])].map((b: string) => {
            const on = brands.includes(b);
            return <button key={b} type="button" onClick={() => set({ brands: on ? brands.filter((x) => x !== b) : [...brands, b] })} className={clsx("rounded-full border px-3 py-1 text-sm", on ? "border-brand-600 bg-brand-50 text-brand-800" : "border-cream-300")}>{b}</button>;
          })}</div>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (brand.trim() && !brands.includes(brand.trim())) set({ brands: [...brands, brand.trim()] }); setBrand(""); }}>
            <Input value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Another brand" /><Button type="submit" variant="outline">Add</Button>
          </form>
        </div>
      )}
    </div>
  );
}

export function scopeText(r: any) {
  if (r.scope === "products") return `Items: ${(r.products || []).map((p: any) => p.name).join(", ")}`;
  if (r.scope === "brands") return `Brands: ${(r.brands || []).join(", ")}`;
  if (r.scope === "categories") return `Categories: ${(r.categories || []).map((c: any) => c.name).join(", ")}`;
  return "All items";
}

export function StorePicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const { stores } = useSession();
  return (
    <div className="flex flex-wrap gap-2">{stores.map((s) => {
      const on = value.includes(s._id);
      return <button key={s._id} type="button" onClick={() => onChange(on ? value.filter((x) => x !== s._id) : [...value, s._id])} className={clsx("rounded-full border px-3 py-1.5 text-sm", on ? "border-brand-600 bg-brand-50 text-brand-800" : "border-cream-300")}>{s.name}</button>;
    })}</div>
  );
}
