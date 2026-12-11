"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useMemo, useState } from "react";
import { Plus, Copy, Trash2, Wand2 } from "lucide-react";
import { Button, Field, Input, Select, Toggle, useToast } from "./ui";
import { useSession } from "./session";
import { api, useApi } from "@/lib/client";

type Variant = { _id?: string; barcode: string; attrs: Record<string, string>; mrp: string; retailPrice: string; wholesalePrice: string; discountPct: string; costPrice: string; active?: boolean; stock?: number };
const blankVariant = (): Variant => ({ barcode: "", attrs: {}, mrp: "", retailPrice: "", wholesalePrice: "", discountPct: "", costPrice: "" });

function AttrInput({ def, value, onChange }: { def: any; value: string; onChange: (v: string) => void }) {
  if (def.type === "select") return (
    <Select value={value || ""} onChange={(e) => onChange(e.target.value)}>
      <option value="">—</option>{def.options.map((o: string) => <option key={o}>{o}</option>)}
    </Select>
  );
  if (def.type === "color") return (
    <div className="flex gap-2">
      <input type="color" value={value || "#7a1426"} onChange={(e) => onChange(e.target.value)} className="h-11 w-12 shrink-0 cursor-pointer rounded-xl border border-cream-300 bg-white p-1" />
      <Input value={value || ""} onChange={(e) => onChange(e.target.value)} placeholder="#hex" />
    </div>
  );
  return <Input type={def.type === "number" ? "number" : "text"} value={value || ""} onChange={(e) => onChange(e.target.value)} />;
}

export function ProductForm({ initial, onSaved, defaultBarcode, compact }: { initial?: any; onSaved: (p: any) => void; defaultBarcode?: string; compact?: boolean }) {
  const { toast } = useToast();
  const { locations, activeLoc } = useSession();
  const { data: cats } = useApi<{ categories: any[] }>("/api/categories");
  const { data: tax } = useApi<{ taxClasses: any[] }>("/api/tax-classes");
  const [f, setF] = useState(() => ({
    name: initial?.name || "", articleNo: initial?.articleNo || "", brand: initial?.brand || "", branded: initial?.branded ?? !!defaultBarcode,
    category: initial?.category?._id || initial?.category || "", subcategory: initial?.subcategory?._id || initial?.subcategory || "",
    attrs: (initial?.attrs || {}) as Record<string, string>, hsn: initial?.hsn || "", taxClass: initial?.taxClass || "", taxInclusive: initial?.taxInclusive ?? true,
    reorderLevel: String(initial?.reorderLevel ?? ""), active: initial?.active ?? true,
  }));
  const [variants, setVariants] = useState<Variant[]>(() => initial?.variants?.length
    ? initial.variants.map((v: any) => ({ ...v, mrp: String(v.mrp ?? ""), retailPrice: String(v.retailPrice ?? ""), wholesalePrice: String(v.wholesalePrice ?? ""), discountPct: String(v.discountPct ?? ""), costPrice: String(v.costPrice ?? "") }))
    : [{ ...blankVariant(), barcode: defaultBarcode || "" }]);
  const [opening, setOpening] = useState<{ location: string; qty: Record<number, string> }>({ location: activeLoc?._id || "", qty: {} });
  const [saving, setSaving] = useState(false);

  const all = cats?.categories || [];
  const tops = all.filter((c) => !c.parent);
  const subs = all.filter((c) => String(c.parent) === String(f.category));
  const cat = all.find((c) => c._id === f.category);
  const sub = all.find((c) => c._id === f.subcategory);
  const defs = useMemo(() => [...(cat?.attributes || []), ...(sub?.attributes || [])], [cat, sub]);
  const productDefs = defs.filter((d) => !d.variant);
  const variantDefs = defs.filter((d) => d.variant);
  useEffect(() => { if (f.subcategory && !subs.some((s) => s._id === f.subcategory)) setF((x) => ({ ...x, subcategory: "" })); }, [f.category]); // eslint-disable-line react-hooks/exhaustive-deps

  const setV = (i: number, patch: Partial<Variant>) => setVariants((vs) => vs.map((v, j) => (j === i ? { ...v, ...patch } : v)));

  async function save() {
    setSaving(true);
    try {
      const body: any = { ...f, variants, reorderLevel: Number(f.reorderLevel) || 0 };
      if (!initial && opening.location && Object.values(opening.qty).some((q) => Number(q) > 0)) body.openingStock = opening;
      const r = initial?._id ? await api(`/api/products/${initial._id}`, { method: "PUT", body }) : await api("/api/products", { body });
      toast(initial?._id ? "Product updated" : "Product created");
      onSaved(r.product);
    } catch (e) { toast((e as Error).message, "error"); }
    finally { setSaving(false); }
  }

  const grid = compact ? "grid gap-3 sm:grid-cols-2" : "grid gap-4 sm:grid-cols-2 lg:grid-cols-3";
  return (
    <div className="space-y-6">
      <section>
        <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-gold-600">Basic details</h3>
        <div className={grid}>
          <Field label="Product name" required className="sm:col-span-2 lg:col-span-1"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Banarasi Katan Silk Saree" /></Field>
          <Field label="Article / design no."><Input value={f.articleNo} onChange={(e) => setF({ ...f, articleNo: e.target.value })} /></Field>
          <Field label="Brand"><Input value={f.brand} onChange={(e) => setF({ ...f, brand: e.target.value })} /></Field>
          <Field label="Category" required><Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}><option value="">Select…</option>{tops.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</Select></Field>
          <Field label="Sub-category"><Select value={f.subcategory} onChange={(e) => setF({ ...f, subcategory: e.target.value })} disabled={!subs.length}><option value="">—</option>{subs.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</Select></Field>
          <div className="flex items-end pb-2"><Toggle checked={f.branded} onChange={(v) => setF({ ...f, branded: v })} label="Branded product" description="Uses the supplier's barcode" /></div>
        </div>
      </section>

      {productDefs.length > 0 && (
        <section>
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-gold-600">{cat?.name} attributes</h3>
          <div className={grid}>
            {productDefs.map((d) => <Field key={d.key} label={d.label} required={d.required}><AttrInput def={d} value={f.attrs[d.key]} onChange={(v) => setF({ ...f, attrs: { ...f.attrs, [d.key]: v } })} /></Field>)}
          </div>
        </section>
      )}

      <section>
        <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-gold-600">GST &amp; stock</h3>
        <div className={grid}>
          <Field label="GST class" hint={!f.taxClass ? `From category: ${cat?.taxClass?.name || "—"}` : undefined}>
            <Select value={f.taxClass} onChange={(e) => setF({ ...f, taxClass: e.target.value })}><option value="">Use category GST</option>{tax?.taxClasses.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}</Select>
          </Field>
          <Field label="HSN code" hint={!f.hsn && cat?.hsn ? `From category: ${cat.hsn}` : undefined}><Input value={f.hsn} onChange={(e) => setF({ ...f, hsn: e.target.value })} /></Field>
          <Field label="Reorder level" hint="Alert when stock at a location falls to this"><Input type="number" min={0} value={f.reorderLevel} onChange={(e) => setF({ ...f, reorderLevel: e.target.value })} /></Field>
          <div className="sm:col-span-2 lg:col-span-3"><Toggle checked={f.taxInclusive} onChange={(v) => setF({ ...f, taxInclusive: v })} label="Selling price includes GST (MRP based – backward calculation)" description="Turn off when GST should be added on top of the price (forward calculation)." /></div>
          {initial?._id && <div className="sm:col-span-2 lg:col-span-3"><Toggle checked={f.active} onChange={(v) => setF({ ...f, active: v })} label="Active" description="Inactive products cannot be billed" /></div>}
        </div>
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-gold-600">Variants, barcodes &amp; pricing</h3>
          <Button size="sm" variant="outline" icon={<Plus className="h-4 w-4" />} onClick={() => setVariants([...variants, { ...blankVariant(), mrp: variants.at(-1)?.mrp || "", retailPrice: variants.at(-1)?.retailPrice || "", wholesalePrice: variants.at(-1)?.wholesalePrice || "", costPrice: variants.at(-1)?.costPrice || "" }])}>Add variant</Button>
        </div>
        {!f.branded && <p className="mb-3 flex items-center gap-1.5 text-xs text-ink-500"><Wand2 className="h-3.5 w-3.5" />Leave barcode empty — a unique barcode will be generated automatically.</p>}
        <div className="space-y-3">
          {variants.map((v, i) => (
            <div key={v._id || i} className="rounded-2xl border border-cream-300 bg-cream-50/60 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-ink-500">Variant {i + 1}{v.stock !== undefined ? ` · stock ${v.stock}` : ""}{v.active === false ? " · inactive" : ""}</span>
                <div className="flex gap-1">
                  <button className="rounded-lg p-1.5 text-ink-500 hover:bg-cream-200" title="Duplicate" onClick={() => setVariants([...variants.slice(0, i + 1), { ...v, _id: undefined, barcode: "", stock: undefined }, ...variants.slice(i + 1)])}><Copy className="h-4 w-4" /></button>
                  {variants.length > 1 && <button className="rounded-lg p-1.5 text-ink-500 hover:bg-red-50 hover:text-red-600" title="Remove" onClick={() => setVariants(variants.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button>}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-8">
                {variantDefs.map((d) => <Field key={d.key} label={d.label}><AttrInput def={d} value={v.attrs[d.key]} onChange={(x) => setV(i, { attrs: { ...v.attrs, [d.key]: x } })} /></Field>)}
                <Field label={`Barcode${f.branded ? " *" : ""}`} className="col-span-2 sm:col-span-1"><Input value={v.barcode} disabled={!!v._id && !!v.stock} onChange={(e) => setV(i, { barcode: e.target.value.trim() })} placeholder={f.branded ? "Scan supplier barcode" : "Auto"} /></Field>
                <Field label="MRP"><Input inputMode="decimal" value={v.mrp} onChange={(e) => setV(i, { mrp: e.target.value })} /></Field>
                <Field label="Retail price *"><Input inputMode="decimal" value={v.retailPrice} onChange={(e) => setV(i, { retailPrice: e.target.value })} placeholder={v.mrp || ""} /></Field>
                <Field label="Wholesale"><Input inputMode="decimal" value={v.wholesalePrice} onChange={(e) => setV(i, { wholesalePrice: e.target.value })} /></Field>
                <Field label="Discount %"><Input inputMode="decimal" value={v.discountPct} onChange={(e) => setV(i, { discountPct: e.target.value })} /></Field>
                <Field label="Cost price"><Input inputMode="decimal" value={v.costPrice} onChange={(e) => setV(i, { costPrice: e.target.value })} /></Field>
                {!initial && <Field label="Opening qty"><Input inputMode="numeric" value={opening.qty[i] || ""} onChange={(e) => setOpening({ ...opening, qty: { ...opening.qty, [i]: e.target.value } })} /></Field>}
                {initial?._id && v._id && <div className="flex items-end pb-2"><Toggle checked={v.active !== false} onChange={(x) => setV(i, { active: x })} label="Active" /></div>}
              </div>
            </div>
          ))}
        </div>
        {!initial && (
          <Field label="Opening stock location" className="mt-3 max-w-sm" hint="Optional. For new stock received from suppliers, use Purchases instead.">
            <Select value={opening.location} onChange={(e) => setOpening({ ...opening, location: e.target.value })}>
              {locations.filter((l) => l.selectable || l.type === "godown").map((l) => <option key={l._id} value={l._id}>{l.name}</option>)}
            </Select>
          </Field>
        )}
      </section>

      <div className="flex justify-end gap-2 border-t border-cream-200 pt-4">
        <Button size="lg" loading={saving} onClick={save}>{initial?._id ? "Save changes" : "Create product"}</Button>
      </div>
    </div>
  );
}
