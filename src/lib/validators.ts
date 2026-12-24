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
  if (p.status && p.status !== "approved") throw bad(p.status === "pending" ? "This promo code is waiting for admin approval" : `This promo code is ${p.status}`);
  const now = new Date();
  if (p.validFrom && now < p.validFrom) throw bad("This promo code is not active yet");
  if (p.validTo && now > new Date(new Date(p.validTo).getTime() + 86399999)) throw bad("This promo code has expired");
  if (p.usageLimit && (p.usedCount || 0) >= p.usageLimit) throw bad("This promo code has reached its usage limit");
  if (p.locations?.length && !p.locations.map(String).includes(String(location))) throw bad("This promo code is not valid at this store");
  return p;
}

/** Validate & normalise a product payload. Generates barcodes for unbranded products. */
/** Item type fixed prices: gift items MRP ₹1 incl. GST, shopping bags ₹0.01 */
export const KIND_PRICE: Record<string, number> = { gift: 1, bag: 0.01 };

/**
 * Validate & normalise a product payload. Generates barcodes for unbranded products.
 * `opts.discountLocked`: item discount % may only be changed by the admin – others keep the saved value.
 */
export async function prepareProduct(d: Record<string, any>, nextBarcode: () => Promise<string>, opts: { discountLocked?: boolean; previous?: { variants: { _id: unknown; discountPct?: number | null }[] } | null } = {}) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const { Category } = await import("@/models");
  if (!d.name?.trim()) throw bad("Product name is required");
  if (!d.category) throw bad("Category is required");
  const kind = ["gift", "bag"].includes(d.kind) ? d.kind : "regular";
  const cats = await Category.find({ _id: { $in: [d.category, d.subcategory].filter(Boolean) } }).lean();
  // GST is compulsory on every sale: the product or its category must have a GST class
  if (!d.taxClass && !cats.some((c) => c.taxClass)) throw bad("Select a GST class (GST is compulsory on every item)");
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
    let mrp = n(v.mrp), retail = n(v.retailPrice) || mrp, wholesale = n(v.wholesalePrice) || retail, discountPct = Math.min(100, n(v.discountPct));
    if (KIND_PRICE[kind]) { mrp = retail = wholesale = KIND_PRICE[kind]; discountPct = 0; } // fixed price, never discounted
    if (!retail) throw bad("Retail price or MRP is required");
    if (mrp && retail > mrp) throw bad("Retail price cannot exceed MRP");
    if (opts.discountLocked && kind === "regular") {
      const prev = opts.previous?.variants.find((x) => v._id && String(x._id) === String(v._id));
      discountPct = prev?.discountPct || 0;
    }
    variants.push({ ...(v._id ? { _id: v._id } : {}), barcode, attrs: vattrs, mrp, retailPrice: retail, wholesalePrice: wholesale,
      discountPct, costPrice: n(v.costPrice), active: v.active !== false });
  }
  return {
    name: d.name.trim(), articleNo: d.articleNo?.trim(), category: d.category, subcategory: d.subcategory || undefined,
    brand: d.brand, branded: !!d.branded, attrs, hsn: d.hsn, taxClass: d.taxClass || undefined, taxInclusive: d.taxInclusive !== false,
    reorderLevel: Number(d.reorderLevel) || 0, unit: d.unit || "PCS", variants, active: d.active !== false, kind,
    ...(kind !== "regular" ? { taxInclusive: true } : {}),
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

export type PurchaseLineIn = { variant: string; qty: number; costPrice?: number; rate?: number; inclusive?: boolean; gstRate?: number | string; mrp?: number; retailPrice?: number; wholesalePrice?: number; discountPct?: number };

export async function buildPurchaseItems(lines: PurchaseLineIn[]) {
  const { loadVariants, variantLabel, mapToObj } = await import("./catalog");
  const { round2 } = await import("./format");
  if (!lines?.length) throw bad("Add at least one item");
  const { purchaseLine, GST_RATES } = await import("./billing");
  void round2;
  const info = await loadVariants(lines.map((l) => l.variant));
  return lines.map((l) => {
    const i = info.get(String(l.variant));
    if (!i) throw bad("One of the items no longer exists");
    const qty = Number(l.qty);
    if (!(qty > 0) || !Number.isInteger(qty)) throw bad(`Enter a valid quantity for ${i.product.name}`);
    // GST is compulsory on every purchase line (0 % must be chosen explicitly for exempt goods)
    if (l.gstRate === undefined || l.gstRate === null || String(l.gstRate).trim() === "") throw bad(`Select the GST % for ${i.product.name} (GST is compulsory on purchases)`);
    const gst = Number(l.gstRate);
    if (!(GST_RATES as readonly number[]).includes(gst)) throw bad(`GST % for ${i.product.name} must be one of ${GST_RATES.join(", ")}`);
    const inclusive = !!l.inclusive;
    const entered = Number(l.rate ?? l.costPrice);
    if (!(entered >= 0) || !Number.isFinite(entered)) throw bad(`Enter the purchase rate for ${i.product.name}`);
    const c = purchaseLine(qty, entered, gst, inclusive);
    const kind = (i.product as { kind?: string }).kind || "regular";
    return {
      product: i.product._id, variant: i.variant._id, barcode: i.variant.barcode, name: variantLabel(i.product, i.variant),
      attrs: mapToObj(i.variant.attrs), hsn: i.hsn, qty, rate: entered, inclusive, costPrice: c.costPrice, gstRate: gst, taxable: c.taxable, tax: c.tax, total: c.total,
      mrp: kind === "regular" && l.mrp !== undefined && String(l.mrp) !== "" ? Number(l.mrp) : i.variant.mrp,
      _pricing: kind === "regular" ? { mrp: l.mrp, retailPrice: l.retailPrice, wholesalePrice: l.wholesalePrice, discountPct: l.discountPct } : {},
    };
  });
}

export async function updatePricing(items: Awaited<ReturnType<typeof buildPurchaseItems>>, opts: { allowDiscount?: boolean } = {}) {
  for (const it of items) {
    const set: Record<string, number> = { "variants.$.costPrice": it.costPrice };
    const pr = it._pricing as Record<string, unknown>;
    // item discount % is admin-only (managers use discount schemes that need admin approval)
    const keys: ("mrp" | "retailPrice" | "wholesalePrice" | "discountPct")[] = opts.allowDiscount ? ["mrp", "retailPrice", "wholesalePrice", "discountPct"] : ["mrp", "retailPrice", "wholesalePrice"];
    for (const k of keys) if (pr[k] !== undefined && pr[k] !== null && String(pr[k]) !== "") set[`variants.$.${k}`] = Number(pr[k]);
    await (await import("@/models")).Product.updateOne({ "variants._id": it.variant }, { $set: set });
  }
}

