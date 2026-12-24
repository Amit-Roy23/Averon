import { z } from "zod";
import { bad } from "./api";
import { Promo } from "@/models";
import { GSTIN_RE, stateFromGstin } from "./states";

export const taxClassSchema = z.object({
  name: z.string().min(1), description: z.string().optional(),
  slabs: z.array(z.object({ upTo: z.number().nullable(), rate: z.number().min(0).max(100) })).min(1),
});

export function cleanAttrs(attrs: unknown) {
  if (!Array.isArray(attrs)) return [];
  const seen = new Set<string>();
  return attrs.filter((a) => a?.label).map((a) => {
    const key = (a.key || a.label).toString().trim().replace(/[^a-zA-Z0-9]+(.)?/g, (_: string, c?: string) => (c ? c.toUpperCase() : "")).replace(/^./, (c: string) => c.toLowerCase());
    if (seen.has(key)) throw bad(`Duplicate attribute "${a.label}"`);
    seen.add(key);
    return { key, label: a.label, type: a.type || "text", options: (a.options || []).map((o: string) => o.trim()).filter(Boolean), required: !!a.required, variant: !!a.variant };
  });
}

export function normalizeCustomer(d: Record<string, unknown>): Record<string, any> & { phone: string } { // eslint-disable-line @typescript-eslint/no-explicit-any
  const phone = String(d.phone || "").replace(/\D/g, "").slice(-10);
  if (phone.length !== 10) throw bad("Enter a valid 10-digit mobile number");
  const gstin = d.gstin ? String(d.gstin).toUpperCase().trim() : "";
  if (gstin && !GSTIN_RE.test(gstin)) throw bad("Invalid GSTIN format");
  return { ...d, phone, gstin: gstin || undefined, stateCode: gstin ? stateFromGstin(gstin) : d.stateCode, type: gstin ? "b2b" : d.type || "b2c" };
}

export function cleanPromo(d: Record<string, unknown>) {
  for (const k of ["validFrom", "validTo"]) if (!d[k]) d[k] = null;
  if (!Array.isArray(d.locations)) d.locations = [];
  return d;
}

export async function findValidPromo(code: string, location: string) {
  const p = await Promo.findOne({ code: code.toUpperCase().trim() }).lean();
  if (!p || !p.active) throw bad("Invalid promo code");
  const now = new Date();
  if (p.validFrom && now < p.validFrom) throw bad("This promo code is not active yet");
  if (p.validTo && now > new Date(new Date(p.validTo).getTime() + 86399999)) throw bad("This promo code has expired");
  if (p.usageLimit && (p.usedCount || 0) >= p.usageLimit) throw bad("This promo code has reached its usage limit");
  if (p.locations?.length && !p.locations.map(String).includes(String(location))) throw bad("This promo code is not valid at this store");
  return p;
}

/** Validate & normalise a product payload. Generates barcodes for unbranded products. */
export async function prepareProduct(d: Record<string, any>, nextBarcode: () => Promise<string>) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const { Category } = await import("@/models");
  if (!d.name?.trim()) throw bad("Product name is required");
  if (!d.category) throw bad("Category is required");
  const cats = await Category.find({ _id: { $in: [d.category, d.subcategory].filter(Boolean) } }).lean();
  const defs = cats.flatMap((c) => c.attributes || []);
  const attrs: Record<string, string> = {};
  for (const def of defs.filter((x) => !x.variant)) {
    const v = d.attrs?.[def.key];
    if (def.required && !v) throw bad(`${def.label} is required`);
    if (v) attrs[def.key] = String(v);
  }
  for (const [k, v] of Object.entries(d.attrs || {})) if (v && !(k in attrs) && !defs.some((x) => x.key === k)) attrs[k] = String(v);
  if (!Array.isArray(d.variants) || !d.variants.length) d.variants = [{}];
  const seen = new Set<string>();
  const variants = [];
  for (const v of d.variants) {
    let barcode = String(v.barcode || "").trim();
    if (!barcode) {
      if (d.branded) throw bad("Branded products need the supplier barcode for every variant");
      barcode = await nextBarcode();
    }
    if (seen.has(barcode)) throw bad(`Barcode ${barcode} is repeated`);
    seen.add(barcode);
    const vattrs: Record<string, string> = {};
    for (const [k, val] of Object.entries(v.attrs || {})) if (val) vattrs[k] = String(val);
    for (const def of defs.filter((x) => x.variant && x.required)) if (!vattrs[def.key]) throw bad(`${def.label} is required for each variant`);
    const n = (x: unknown) => Math.max(0, Number(x) || 0);
    const mrp = n(v.mrp), retail = n(v.retailPrice) || mrp;
    if (!retail) throw bad("Retail price or MRP is required");
    if (mrp && retail > mrp) throw bad("Retail price cannot exceed MRP");
    variants.push({ ...(v._id ? { _id: v._id } : {}), barcode, attrs: vattrs, mrp, retailPrice: retail, wholesalePrice: n(v.wholesalePrice) || retail,
      discountPct: Math.min(100, n(v.discountPct)), costPrice: n(v.costPrice), active: v.active !== false });
  }
  return {
    name: d.name.trim(), articleNo: d.articleNo?.trim(), category: d.category, subcategory: d.subcategory || undefined,
    brand: d.brand, branded: !!d.branded, attrs, hsn: d.hsn, taxClass: d.taxClass || undefined, taxInclusive: d.taxInclusive !== false,
    reorderLevel: Number(d.reorderLevel) || 0, unit: d.unit || "PCS", variants, active: d.active !== false,
  };
}

/** Values typed with "Add new…" in a select attribute are added to the category's option list for next time. */
export async function learnSelectOptions(p: { category?: unknown; subcategory?: unknown; attrs?: Record<string, string>; variants: { attrs?: Record<string, string> }[] }) {
  const { Category } = await import("@/models");
  const cats = await Category.find({ _id: { $in: [p.category, p.subcategory].filter(Boolean) } });
  for (const c of cats) {
    let changed = false;
    for (const def of c.attributes || []) {
      if (def.type !== "select" || !def.key) continue;
      const values = def.variant ? p.variants.map((v) => v.attrs?.[def.key!]) : [p.attrs?.[def.key]];
      for (const raw of values) {
        const v = String(raw || "").trim();
        if (v && v.length <= 40 && !(def.options || []).some((o) => o.toLowerCase() === v.toLowerCase())) { def.options.push(v); changed = true; }
      }
    }
    if (changed) { c.markModified("attributes"); await c.save(); }
  }
}

export type PurchaseLineIn = { variant: string; qty: number; costPrice: number; gstRate?: number; mrp?: number; retailPrice?: number; wholesalePrice?: number; discountPct?: number };

export async function buildPurchaseItems(lines: PurchaseLineIn[]) {
  const { loadVariants, variantLabel, mapToObj } = await import("./catalog");
  const { round2 } = await import("./format");
  if (!lines?.length) throw bad("Add at least one item");
  const info = await loadVariants(lines.map((l) => l.variant));
  return lines.map((l) => {
    const i = info.get(String(l.variant));
    if (!i) throw bad("One of the items no longer exists");
    const qty = Number(l.qty);
    if (!(qty > 0) || !Number.isInteger(qty)) throw bad(`Enter a valid quantity for ${i.product.name}`);
    const cost = Math.max(0, Number(l.costPrice) || 0);
    const rate = Math.max(0, Number(l.gstRate) || 0);
    const taxable = round2(qty * cost), tax = round2((taxable * rate) / 100);
    return {
      product: i.product._id, variant: i.variant._id, barcode: i.variant.barcode, name: variantLabel(i.product, i.variant),
      attrs: mapToObj(i.variant.attrs), hsn: i.hsn, qty, costPrice: cost, gstRate: rate, taxable, tax, total: round2(taxable + tax),
      _pricing: { mrp: l.mrp, retailPrice: l.retailPrice, wholesalePrice: l.wholesalePrice, discountPct: l.discountPct },
    };
  });
}

export async function updatePricing(items: Awaited<ReturnType<typeof buildPurchaseItems>>) {
  for (const it of items) {
    const set: Record<string, number> = { "variants.$.costPrice": it.costPrice };
    const pr = it._pricing;
    for (const k of ["mrp", "retailPrice", "wholesalePrice", "discountPct"] as const) if (pr[k] !== undefined && pr[k] !== null && String(pr[k]) !== "") set[`variants.$.${k}`] = Number(pr[k]);
    await (await import("@/models")).Product.updateOne({ "variants._id": it.variant }, { $set: set });
  }
}

