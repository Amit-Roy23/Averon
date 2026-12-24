"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useMemo, useState } from "react";
import { Plus, Copy, Trash2, Wand2, List } from "lucide-react";
import { clsx } from "clsx";
import { Badge, Button, Field, Input, Segmented, Select, Toggle, useToast } from "./ui";
import { useSession } from "./session";
import { BarcodeField } from "./BarcodeField";
import { api, useApi } from "@/lib/client";

type Variant = { _id?: string; barcode: string; attrs: Record<string, string>; mrp: string; retailPrice: string; wholesalePrice: string; discountPct: string; costPrice: string; active?: boolean; stock?: number };
const blankVariant = (): Variant => ({ barcode: "", attrs: {}, mrp: "", retailPrice: "", wholesalePrice: "", discountPct: "", costPrice: "" });

const COLOURS = ["Red", "Maroon", "Pink", "Rani Pink", "Peach", "Orange", "Mustard", "Yellow", "Cream", "Off White", "White", "Beige", "Gold", "Silver", "Grey", "Black",
  "Navy Blue", "Royal Blue", "Sky Blue", "Teal", "Turquoise", "Green", "Bottle Green", "Mint", "Olive", "Purple", "Lavender", "Wine", "Magenta", "Brown", "Multicolour"];
export const SIZES = ["Free Size", "XS", "S", "M", "L", "XL", "XXL", "3XL", "4XL", "5XL", "28", "30", "32", "34", "36", "38", "40", "42", "44", "46"];
/** Size / Colour can be added to any product, even when its category does not define them */
const BUILTIN: Record<string, any> = {
  size: { key: "size", label: "Size", type: "select", options: SIZES, variant: true, builtin: true },
  color: { key: "color", label: "Colour", type: "text", variant: true, builtin: true },
};

/** Select with a fixed list + "Add new…" so staff are never stuck with a missing option */
function AttrInput({ def, value, onChange }: { def: any; value: string; onChange: (v: string) => void }) {
  const options: string[] = def.options || [];
  const [custom, setCustom] = useState(false);
  if (def.type === "select") {
    if (custom || (value && !options.includes(value))) return (
      <div className="flex gap-1.5">
        <Input autoFocus={custom} value={value || ""} onChange={(e) => onChange(e.target.value)} placeholder={`New ${def.label.toLowerCase()}`} />
        {options.length > 0 && <Button variant="ghost" size="icon" title="Choose from list" onClick={() => { setCustom(false); onChange(""); }}><List className="h-4 w-4" /></Button>}
      </div>
    );
    return (
      <Select value={value || ""} onChange={(e) => (e.target.value === "__new" ? (setCustom(true), onChange("")) : onChange(e.target.value))}>
        <option value="">—</option>{options.map((o) => <option key={o}>{o}</option>)}
        <option value="__new">+ Add new…</option>
      </Select>
    );
  }
  if (def.type === "color") return (
    <div className="flex gap-2">
      <input type="color" value={value || "#7a1426"} onChange={(e) => onChange(e.target.value)} className="h-11 w-12 shrink-0 cursor-pointer rounded-xl border border-cream-300 bg-white p-1" />
      <Input value={value || ""} onChange={(e) => onChange(e.target.value)} placeholder="#hex" />
    </div>
  );
  const isColour = /^colou?r$/i.test(def.key) || /^colou?r$/i.test(def.label);
  return <>
    <Input type={def.type === "number" ? "number" : "text"} list={isColour ? "averon-colours" : undefined} value={value || ""} onChange={(e) => onChange(e.target.value)} placeholder={isColour ? "e.g. Maroon" : undefined} />
    {isColour && <datalist id="averon-colours">{COLOURS.map((c) => <option key={c} value={c} />)}</datalist>}
  </>;
}

function StepTitle({ n, children, className }: { n: number; children: React.ReactNode; className?: string }) {
  return (
    <h3 className={clsx("mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-gold-600", className)}>
      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand-700 text-xs text-white">{n}</span>{children}
    </h3>
  );
}

export function ProductForm({ initial, onSaved, defaultBarcode, compact }: { initial?: any; onSaved: (p: any) => void; defaultBarcode?: string; compact?: boolean }) {
  const { toast } = useToast();
  const { locations, activeLoc, user } = useSession();
  const isAdmin = user.role === "admin";
  const { data: cats } = useApi<{ categories: any[] }>("/api/categories");
  const { data: tax } = useApi<{ taxClasses: any[] }>("/api/tax-classes");
  const [f, setF] = useState(() => ({
    name: initial?.name || "", articleNo: initial?.articleNo || "", brand: initial?.brand || "", branded: initial?.branded ?? !!defaultBarcode,
    category: initial?.category?._id || initial?.category || "", subcategory: initial?.subcategory?._id || initial?.subcategory || "",
    attrs: (initial?.attrs || {}) as Record<string, string>, hsn: initial?.hsn || "", taxClass: initial?.taxClass || "", taxInclusive: initial?.taxInclusive ?? true,
    reorderLevel: String(initial?.reorderLevel ?? ""), active: initial?.active ?? true, kind: (initial?.kind || "regular") as "regular" | "gift" | "bag",
  }));
  const [variants, setVariants] = useState<Variant[]>(() => initial?.variants?.length
    ? initial.variants.map((v: any) => ({ ...v, mrp: String(v.mrp ?? ""), retailPrice: String(v.retailPrice ?? ""), wholesalePrice: String(v.wholesalePrice ?? ""), discountPct: String(v.discountPct ?? ""), costPrice: String(v.costPrice ?? "") }))
    : [{ ...blankVariant(), barcode: defaultBarcode || "" }]);
  const [opening, setOpening] = useState<{ location: string; qty: Record<number, string> }>({ location: activeLoc?._id || "", qty: {} });
  const [saving, setSaving] = useState(false);
  // built-in Size / Colour switched on for this product (auto-on when saved variants already use them)
  const [extra, setExtra] = useState<string[]>(() => Object.keys(BUILTIN).filter((k) => (initial?.variants || []).some((v: any) => v.attrs?.[k])));
  const [quickNew, setQuickNew] = useState("");

  const all = (cats?.categories || []).filter((c) => c.active !== false || c._id === f.category || c._id === f.subcategory);
  const tops = all.filter((c) => !c.parent);
  const subs = all.filter((c) => String(c.parent) === String(f.category));
  const cat = all.find((c) => c._id === f.category);
  const sub = all.find((c) => c._id === f.subcategory);
  const catDefs = useMemo(() => [...(cat?.attributes || []), ...(sub?.attributes || [])], [cat, sub]);
  const missingBuiltin = Object.keys(BUILTIN).filter((k) => !catDefs.some((d) => d.key === k));
  const defs = useMemo(() => [...catDefs, ...extra.filter((k) => !catDefs.some((d) => d.key === k)).map((k) => BUILTIN[k])], [catDefs, extra]);
  const productDefs = defs.filter((d) => !d.variant);
  const variantDefs = defs.filter((d) => d.variant);
  const quickDef = variantDefs.find((d) => d.type === "select" && d.options?.length);
  useEffect(() => { if (f.subcategory && cats && !subs.some((s) => s._id === f.subcategory)) setF((x) => ({ ...x, subcategory: "" })); }, [f.category]); // eslint-disable-line react-hooks/exhaustive-deps

  const setV = (i: number, patch: Partial<Variant>) => setVariants((vs) => vs.map((v, j) => (j === i ? { ...v, ...patch } : v)));
  const chooseCategory = (c: any) => setF((x) => ({ ...x, category: c._id, subcategory: "", branded: initial?._id || defaultBarcode ? x.branded : !!c.branded }));

  // suggested name from sub-category + product attributes + category, e.g. "Banarasi Silk Zari Saree"
  const singular = (n?: string) => (n || "").replace(/ies$/i, "y").replace(/([^s])s$/i, "$1");
  const suggestion = [...new Set([sub?.name, ...productDefs.filter((d) => d.type !== "color" && d.type !== "number").map((d) => f.attrs[d.key]), f.branded ? f.brand : ""].filter(Boolean))]
    .join(" ").concat(cat ? ` ${singular(cat.name)}` : "").trim();

  function toggleQuick(opt: string) {
    if (!quickDef) return;
    const k = quickDef.key;
    const idx = variants.findIndex((v) => v.attrs[k] === opt);
    if (idx >= 0) {
      if (variants[idx]._id) return toast("This variant is already saved: mark it inactive instead", "info");
      if (variants.length === 1) return setV(0, { attrs: { ...variants[0].attrs, [k]: "" } });
      return setVariants(variants.filter((_, j) => j !== idx));
    }
    const blank = variants.findIndex((v) => !v._id && !v.attrs[k]);
    if (blank >= 0) return setV(blank, { attrs: { ...variants[blank].attrs, [k]: opt } });
    const last = variants.at(-1);
    setVariants([...variants, { ...blankVariant(), attrs: { ...(last?.attrs || {}), [k]: opt }, mrp: last?.mrp || "", retailPrice: last?.retailPrice || "", wholesalePrice: last?.wholesalePrice || "", discountPct: last?.discountPct || "", costPrice: last?.costPrice || "" }]);
  }
  const addVariant = () => { const l = variants.at(-1); setVariants([...variants, { ...blankVariant(), mrp: l?.mrp || "", retailPrice: l?.retailPrice || "", wholesalePrice: l?.wholesalePrice || "", discountPct: l?.discountPct || "", costPrice: l?.costPrice || "" }]); };

  async function save() {
    setSaving(true);
    try {
      const body: any = { ...f, name: f.name.trim() || suggestion, variants, reorderLevel: Number(f.reorderLevel) || 0 };
      if (!initial && opening.location && Object.values(opening.qty).some((q) => Number(q) > 0)) body.openingStock = opening;
      const r = initial?._id ? await api(`/api/products/${initial._id}`, { method: "PUT", body }) : await api("/api/products", { body });
      toast(initial?._id ? "Product updated" : "Product created");
      onSaved(r.product);
    } catch (e) { toast((e as Error).message, "error"); }
    finally { setSaving(false); }
  }

  const grid = compact ? "grid gap-3 sm:grid-cols-2" : "grid gap-4 sm:grid-cols-2 lg:grid-cols-3";

  // ---- step 1: choose the category; the rest of the form follows its attributes
  if (!cat) return (
    <div className="space-y-4">
      <StepTitle n={1}>What are you adding?</StepTitle>
      {!cats ? <p className="text-sm text-ink-500">Loading categories…</p> : !tops.length ? <p className="text-sm text-ink-500">No categories yet. Create them in Categories &amp; Attributes first.</p> : (
        <div className={clsx("grid gap-3", compact ? "sm:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-3")}>
          {tops.map((c) => (
            <button key={c._id} type="button" onClick={() => chooseCategory(c)} className="rounded-2xl border border-cream-300 bg-white p-4 text-left transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-lift">
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-xl font-semibold text-brand-800">{c.name}</span>
                {c.branded && <Badge tone="blue">Branded</Badge>}
              </div>
              <div className="mt-1 text-xs text-ink-500">{(c.attributes || []).map((a: any) => a.label).join(" · ") || "No attributes"}</div>
              <div className="mt-2 text-[11px] text-ink-400">{all.filter((x) => String(x.parent) === c._id).map((x) => x.name).join(", ")}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-cream-300 bg-cream-50/70 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm"><span className="text-ink-500">Category</span> <b className="text-brand-800">{cat.name}</b>{sub && <> › <b className="text-brand-800">{sub.name}</b></>}</div>
          <button type="button" className="text-sm font-medium text-brand-700 hover:underline" onClick={() => setF({ ...f, category: "", subcategory: "" })}>Change category</button>
        </div>
        {subs.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {subs.map((x) => (
              <button key={x._id} type="button" onClick={() => {
                const on = f.subcategory !== x._id;
                const match = on ? productDefs.find((d) => d.type === "select" && d.options?.some((o: string) => o.toLowerCase() === x.name.toLowerCase())) : null;
                setF({ ...f, subcategory: on ? x._id : "", attrs: match ? { ...f.attrs, [match.key]: match.options.find((o: string) => o.toLowerCase() === x.name.toLowerCase()) } : f.attrs });
              }}
                className={clsx("rounded-full border px-3 py-1 text-sm transition", f.subcategory === x._id ? "border-brand-700 bg-brand-700 text-white" : "border-cream-300 bg-white hover:border-brand-300")}>{x.name}</button>
            ))}
          </div>
        )}
      </section>

      <section>
        <StepTitle n={1}>{singular(cat.name)} details</StepTitle>
        <div className="mb-4">
          <div className="label">Item type</div>
          <Segmented value={f.kind} onChange={(k) => { setF({ ...f, kind: k }); if (k !== "regular") setVariants((vs) => vs.map((v) => ({ ...v, mrp: k === "gift" ? "1" : "0.01", retailPrice: k === "gift" ? "1" : "0.01", wholesalePrice: k === "gift" ? "1" : "0.01", discountPct: "" }))); }}
            options={[{ value: "regular", label: "Regular item" }, { value: "gift", label: "Gift item (₹1)" }, { value: "bag", label: "Shopping bag (₹0.01)" }]} />
          {f.kind === "gift" && <p className="mt-1.5 text-xs text-ink-500">MRP ₹1 including GST. Kept in stock by barcode and given only through approved gift offers. It can never be billed on its own.</p>}
          {f.kind === "bag" && <p className="mt-1.5 text-xs text-ink-500">Price ₹0.01. Added to a bill only when its barcode is scanned as an item. No discounts apply.</p>}
        </div>
        <div className={grid}>
          {productDefs.map((d) => <Field key={d.key} label={d.label} required={d.required}><AttrInput def={d} value={f.attrs[d.key]} onChange={(v) => setF({ ...f, attrs: { ...f.attrs, [d.key]: v } })} /></Field>)}
          <div className="flex items-end pb-2"><Toggle checked={f.branded} onChange={(v) => setF({ ...f, branded: v })} label="Branded product" description="Uses the supplier's barcode" /></div>
          {f.branded && <Field label="Brand"><Input value={f.brand} onChange={(e) => setF({ ...f, brand: e.target.value })} placeholder="e.g. Jockey, Lux" /></Field>}
          <Field label="Article / design no."><Input value={f.articleNo} onChange={(e) => setF({ ...f, articleNo: e.target.value })} /></Field>
          <Field label="Product name" required={!suggestion} className="sm:col-span-2 lg:col-span-1" hint={!f.name && suggestion ? <button type="button" className="text-brand-700 hover:underline" onClick={() => setF({ ...f, name: suggestion })}>Use “{suggestion}”</button> : undefined}>
            <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={suggestion || "Product name"} />
          </Field>
        </div>
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <StepTitle n={2} className="mb-0">{variantDefs.length ? `${variantDefs.filter((d) => d.type !== "color").map((d) => d.label).join(" / ")}, barcode & price` : "Barcode & price"}</StepTitle>
          <div className="flex flex-wrap gap-2">
            {missingBuiltin.map((k) => { const on = extra.includes(k); return (
              <Button key={k} size="sm" variant={on ? "secondary" : "outline"} onClick={() => {
                if (on && variants.some((v) => v.attrs[k] && v._id)) return toast(`Saved variants use ${BUILTIN[k].label.toLowerCase()} – clear it on each variant first`, "info");
                setExtra(on ? extra.filter((x) => x !== k) : [...extra, k]);
                if (on) setVariants((vs) => vs.map((v) => { const a = { ...v.attrs }; delete a[k]; return { ...v, attrs: a }; }));
              }}>{on ? `– ${BUILTIN[k].label}` : `+ ${BUILTIN[k].label}`}</Button>
            ); })}
            <Button size="sm" variant="outline" icon={<Plus className="h-4 w-4" />} onClick={addVariant}>Add variant</Button>
          </div>
        </div>
        {quickDef && (
          <div className="mb-3 rounded-2xl border border-dashed border-cream-300 p-3">
            <div className="mb-2 text-xs font-medium text-ink-500">Quick add by {quickDef.label.toLowerCase()}: each one becomes a separate item with its own barcode</div>
            <div className="flex flex-wrap gap-1.5">
              {[...quickDef.options, ...[...new Set(variants.map((v) => v.attrs[quickDef.key]).filter((x) => x && !quickDef.options.includes(x)))]].map((o: string) => { const on = variants.some((v) => v.attrs[quickDef.key] === o); return (
                <button key={o} type="button" onClick={() => toggleQuick(o)} className={clsx("min-w-10 rounded-lg border px-2.5 py-1 text-sm transition", on ? "border-brand-700 bg-brand-700 text-white" : "border-cream-300 bg-white hover:border-brand-300")}>{o}</button>
              ); })}
              <form className="flex" onSubmit={(e) => { e.preventDefault(); const v = quickNew.trim(); if (v && !variants.some((x) => x.attrs[quickDef.key] === v)) toggleQuick(v); setQuickNew(""); }}>
                <input value={quickNew} onChange={(e) => setQuickNew(e.target.value)} placeholder="+ other" aria-label={`Add another ${quickDef.label.toLowerCase()}`}
                  className="w-20 rounded-lg border border-dashed border-cream-300 bg-white px-2 py-1 text-sm outline-none focus:border-brand-400" />
              </form>
            </div>
          </div>
        )}
        {!f.branded && <p className="mb-3 flex items-center gap-1.5 text-xs text-ink-500"><Wand2 className="h-3.5 w-3.5" />Type or scan your own item code, tap the wand to generate one, or leave it empty: a unique barcode is generated on save.</p>}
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
                <Field label={`Barcode${f.branded ? " *" : ""}`} className="col-span-2 sm:col-span-1"><BarcodeField value={v.barcode} disabled={!!v._id && !!v.stock} onChange={(b) => setV(i, { barcode: b })} placeholder={f.branded ? "Scan / type supplier barcode" : "Type, scan or leave empty"} productId={initial?._id} siblings={variants.filter((_, j) => j !== i).map((x) => x.barcode).filter(Boolean)} /></Field>
                <Field label="MRP"><Input inputMode="decimal" disabled={f.kind !== "regular"} value={v.mrp} onChange={(e) => setV(i, { mrp: e.target.value })} /></Field>
                <Field label="Retail price *"><Input inputMode="decimal" disabled={f.kind !== "regular"} value={v.retailPrice} onChange={(e) => setV(i, { retailPrice: e.target.value })} placeholder={v.mrp || ""} /></Field>
                <Field label="Wholesale"><Input inputMode="decimal" disabled={f.kind !== "regular"} value={v.wholesalePrice} onChange={(e) => setV(i, { wholesalePrice: e.target.value })} /></Field>
                <Field label="Discount %" hint={!isAdmin ? "Admin only – use Offers & Discounts" : undefined}><Input inputMode="decimal" disabled={!isAdmin || f.kind !== "regular"} value={v.discountPct} onChange={(e) => setV(i, { discountPct: e.target.value })} /></Field>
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

      <section>
        <StepTitle n={3}>GST &amp; reorder level</StepTitle>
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

      <div className="flex justify-end gap-2 border-t border-cream-200 pt-4">
        <Button size="lg" loading={saving} onClick={save}>{initial?._id ? "Save changes" : "Create product"}</Button>
      </div>
    </div>
  );
}
