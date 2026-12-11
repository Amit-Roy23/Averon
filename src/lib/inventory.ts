import { Types, type PipelineStage } from "mongoose";
import { Location, Product, Stock, Category } from "@/models";
import { allowedLocations, escapeRegex, forbidden, type AuthUser } from "./api";
import { mapToObj, taxInfoFor } from "./catalog";
import { taxFor, type TaxSlab } from "./billing";

type AnyDoc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export type LocLite = { _id: string; name: string; code: string; type: "store" | "godown" };

/** Locations whose stock the user may see: admin/manager/accountant all; operators their stores + godowns. */
export async function visibleStockLocations(user: AuthUser): Promise<LocLite[]> {
  const allowed = allowedLocations(user);
  const f: AnyDoc = { active: { $ne: false } };
  if (allowed) f.$or = [{ _id: { $in: allowed.map((x) => new Types.ObjectId(x)) } }, { type: "godown" }];
  const locs = await Location.find(f).select("name code type").sort({ type: -1, name: 1 }).lean();
  return locs.map((l) => ({ _id: String(l._id), name: l.name, code: l.code, type: l.type as LocLite["type"] }));
}

/** Restrict to one location (checked against what the user may see) or all visible ones. */
export function pickLocations(visible: LocLite[], requested?: string | null) {
  if (!requested || requested === "all") return visible;
  const one = visible.filter((l) => l._id === requested);
  if (!one.length) throw forbidden("You cannot view stock of this location");
  return one;
}

/** GST rate that applies to one unit sold at `price`. */
export function gstRateAt(slabs: TaxSlab[], price: number, inclusive: boolean) {
  return taxFor(price, 1, slabs, inclusive).rate;
}

/** Product filter from search text + category / sub-category id. */
export async function productFilter(q?: string | null, category?: string | null, active = true) {
  const conds: AnyDoc[] = [];
  if (active) conds.push({ active: true });
  if (q?.trim()) {
    const t = q.trim();
    const r = new RegExp(escapeRegex(t), "i");
    conds.push({ $or: [{ name: r }, { articleNo: r }, { brand: r }, { "variants.barcode": t }] });
  }
  if (category && Types.ObjectId.isValid(category)) {
    const c = await Category.findById(category).select("parent").lean();
    conds.push(c?.parent ? { subcategory: c._id } : { category: new Types.ObjectId(category) });
  }
  return conds.length ? { $and: conds } : {};
}

/**
 * One row per variant (every item, also new ones without stock) with the
 * quantity at each location, plus a category / sub-category summary.
 */
export async function stockMatrix(opts: {
  locations: LocLite[]; q?: string | null; category?: string | null; onlyInStock?: boolean;
  page?: number; limit?: number; showCost?: boolean;
}) {
  const locIds = opts.locations.map((l) => new Types.ObjectId(l._id));
  const pf = await productFilter(opts.q, opts.category);
  const limit = Math.min(500, opts.limit || 100), page = Math.max(1, opts.page || 1);

  // stock per variant for the chosen locations
  const stockAgg = await Stock.aggregate([
    { $match: { location: { $in: locIds } } },
    { $group: { _id: "$variant", total: { $sum: "$qty" }, by: { $push: { l: "$location", q: "$qty" } } } },
  ]);
  const stockByVariant = new Map<string, { total: number; by: Record<string, number> }>();
  for (const s of stockAgg) {
    const by: Record<string, number> = {};
    for (const x of s.by) by[String(x.l)] = (by[String(x.l)] || 0) + x.q;
    stockByVariant.set(String(s._id), { total: s.total, by });
  }

  // rows: variants of matching products (in-stock filter applied in the pipeline)
  const base: PipelineStage[] = [{ $match: pf }, { $unwind: "$variants" }, { $match: { "variants.active": { $ne: false } } }];
  const inStockIds = [...stockByVariant.entries()].filter(([, s]) => s.total > 0).map(([id]) => new Types.ObjectId(id));
  if (opts.onlyInStock) base.push({ $match: { "variants._id": { $in: inStockIds } } });
  const [res] = await Product.aggregate([
    ...base,
    { $sort: { updatedAt: -1, _id: 1, "variants._id": 1 } },
    { $facet: {
      rows: [{ $skip: (page - 1) * limit }, { $limit: limit }],
      count: [{ $count: "n" }],
    } },
  ]);
  const rowsRaw: AnyDoc[] = res?.rows || [];
  const total: number = res?.count?.[0]?.n || 0;

  const catIds = [...new Set(rowsRaw.flatMap((p) => [p.category, p.subcategory].filter(Boolean).map(String)))];
  const cats = await Category.find({ _id: { $in: catIds } }).select("name").lean();
  const catName = new Map(cats.map((c) => [String(c._id), c.name]));
  const tax = await taxInfoFor(rowsRaw);

  const rows = rowsRaw.map((p) => {
    const v = p.variants;
    const s = stockByVariant.get(String(v._id));
    const t = tax.get(String(p._id));
    const price = v.retailPrice || v.mrp || 0;
    return {
      product: String(p._id), variant: String(v._id), name: p.name, articleNo: p.articleNo, brand: p.brand,
      category: catName.get(String(p.category)) || "", subcategory: p.subcategory ? catName.get(String(p.subcategory)) || "" : "",
      barcode: v.barcode, attrs: mapToObj(v.attrs), mrp: v.mrp, retailPrice: v.retailPrice, wholesalePrice: v.wholesalePrice,
      discountPct: v.discountPct || 0, costPrice: opts.showCost ? v.costPrice : undefined,
      gstRate: t ? gstRateAt(t.slabs, price * (1 - (v.discountPct || 0) / 100), p.taxInclusive !== false) : 0, hsn: t?.hsn,
      reorderLevel: p.reorderLevel || 0, qty: s?.by || {}, total: s?.total || 0, isNew: !s,
    };
  });

  // summary per category › sub-category (whole filter, not just this page)
  const sumAgg = await Product.aggregate([
    ...base,
    { $group: { _id: { c: "$category", s: "$subcategory" }, items: { $sum: 1 }, variants: { $push: "$variants._id" } } },
  ]);
  const allCatIds = [...new Set(sumAgg.flatMap((g) => [g._id.c, g._id.s].filter(Boolean).map(String)))];
  const allCats = await Category.find({ _id: { $in: allCatIds } }).select("name parent").lean();
  const nm = new Map(allCats.map((c) => [String(c._id), c.name]));
  const summary = new Map<string, { _id: string; name: string; pieces: number; items: number; subs: Map<string, { _id: string; name: string; pieces: number; items: number }> }>();
  for (const g of sumAgg) {
    const cid = String(g._id.c);
    const pieces = (g.variants as Types.ObjectId[]).reduce((a, id) => a + Math.max(0, stockByVariant.get(String(id))?.total || 0), 0);
    const c = summary.get(cid) || { _id: cid, name: nm.get(cid) || "Uncategorised", pieces: 0, items: 0, subs: new Map() };
    c.pieces += pieces; c.items += g.items;
    const sid = g._id.s ? String(g._id.s) : "";
    const sub = c.subs.get(sid) || { _id: sid, name: sid ? nm.get(sid) || "—" : "Other / no sub-category", pieces: 0, items: 0 };
    sub.pieces += pieces; sub.items += g.items;
    c.subs.set(sid, sub);
    summary.set(cid, c);
  }
  const cs = [...summary.values()].map((c) => ({ ...c, subs: [...c.subs.values()].sort((a, b) => a.name.localeCompare(b.name)) })).sort((a, b) => a.name.localeCompare(b.name));

  return { locations: opts.locations, rows, total, page, limit, summary: cs };
}
