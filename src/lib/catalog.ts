import { Types } from "mongoose";
import { Product, Category, TaxClass, Stock } from "@/models";
import type { TaxSlab } from "./billing";

type AnyDoc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export const mapToObj = (m: unknown): Record<string, string> =>
  !m ? {} : m instanceof Map ? Object.fromEntries(m) : (m as Record<string, string>);

/** Resolve GST slabs and HSN for products (product → subcategory → category). */
export async function taxInfoFor(products: AnyDoc[]) {
  const idOf = (x: unknown) => (x && typeof x === "object" && "_id" in (x as AnyDoc) ? String((x as AnyDoc)._id) : x ? String(x) : "");
  products = products.map((p) => ({ ...p, category: idOf(p.category), subcategory: idOf(p.subcategory) || undefined, taxClass: idOf(p.taxClass) || undefined }));
  const catIds = new Set<string>(), taxIds = new Set<string>();
  for (const p of products) { if (p.category) catIds.add(String(p.category)); if (p.subcategory) catIds.add(String(p.subcategory)); if (p.taxClass) taxIds.add(String(p.taxClass)); }
  const cats = await Category.find({ _id: { $in: [...catIds] } }).lean();
  cats.forEach((c) => c.taxClass && taxIds.add(String(c.taxClass)));
  const taxes = await TaxClass.find({ _id: { $in: [...taxIds] } }).lean();
  const catMap = new Map(cats.map((c) => [String(c._id), c]));
  const taxMap = new Map(taxes.map((t) => [String(t._id), t]));
  const out = new Map<string, { slabs: TaxSlab[]; hsn: string; taxClassName: string }>();
  for (const p of products) {
    const sub = p.subcategory ? catMap.get(String(p.subcategory)) : undefined;
    const cat = catMap.get(String(p.category));
    const taxId = p.taxClass || sub?.taxClass || cat?.taxClass;
    const tc = taxId ? taxMap.get(String(taxId)) : undefined;
    out.set(String(p._id), {
      slabs: (tc?.slabs || []).map((s: AnyDoc) => ({ upTo: s.upTo ?? null, rate: s.rate })),
      hsn: p.hsn || sub?.hsn || cat?.hsn || "",
      taxClassName: tc?.name || "No GST",
    });
  }
  return out;
}

/** Product + variant lookup by variant ids, with tax info */
export async function loadVariants(variantIds: string[]) {
  const ids = variantIds.filter((v) => Types.ObjectId.isValid(v)).map((v) => new Types.ObjectId(v));
  const products = await Product.find({ "variants._id": { $in: ids } }).lean();
  const tax = await taxInfoFor(products);
  const map = new Map<string, { product: AnyDoc; variant: AnyDoc; slabs: TaxSlab[]; hsn: string }>();
  for (const p of products) for (const v of p.variants) {
    const t = tax.get(String(p._id))!;
    map.set(String(v._id), { product: p, variant: v, slabs: t.slabs, hsn: t.hsn });
  }
  return map;
}

export function variantLabel(p: AnyDoc, v: AnyDoc) {
  const a = Object.values(mapToObj(v.attrs)).filter(Boolean).join(" / ");
  return a ? `${p.name} (${a})` : p.name;
}

export async function stockMap(locationId: string, variantIds: (string | Types.ObjectId)[]) {
  const rows = await Stock.find({ location: locationId, variant: { $in: variantIds } }).lean();
  return new Map(rows.map((r) => [String(r.variant), r.qty as number]));
}

/** Shape a product for the client (variants with plain attrs) */
export function serializeProduct(p: AnyDoc) {
  return {
    ...p, _id: String(p._id), attrs: mapToObj(p.attrs),
    variants: (p.variants || []).map((v: AnyDoc) => ({ ...v, _id: String(v._id), attrs: mapToObj(v.attrs) })),
  };
}
