import { Types } from "mongoose";
import { route, body, escapeRegex, assertLocation } from "@/lib/api";
import { Product, Stock, Category } from "@/models";
import { prepareProduct, learnSelectOptions } from "@/lib/validators";
import { nextBarcode } from "@/lib/counters";
import { getSettings } from "@/lib/settings";
import { applyStock } from "@/lib/stock";
import { serializeProduct, taxInfoFor } from "@/lib/catalog";
import { visibleStockLocations, gstRateAt } from "@/lib/inventory";

export const GET = route(async ({ req, user }) => {
  const sp = req.nextUrl.searchParams;
  const q = sp.get("q")?.trim();
  const f: Record<string, unknown> = {};
  if (q) {
    const r = new RegExp(escapeRegex(q), "i");
    f.$or = [{ name: r }, { articleNo: r }, { brand: r }, { "variants.barcode": q }];
  }
  if (sp.get("category")) {
    const cat = sp.get("category")!;
    const children = await Category.find({ parent: cat }).select("_id").lean();
    f.$and = [{ $or: [{ category: cat }, { subcategory: cat }, { subcategory: { $in: children.map((c) => c._id) } }] }];
  }
  if (sp.get("active") !== "all") f.active = true;
  if (sp.get("kind")) f.kind = sp.get("kind") === "regular" ? { $in: ["regular", null] } : sp.get("kind");
  if (sp.get("brands") === "1") return { brands: (await Product.distinct("brand", { brand: { $nin: [null, ""] } })).sort() };
  const page = Math.max(1, Number(sp.get("page")) || 1), limit = Math.min(200, Number(sp.get("limit")) || 50);
  const [items, total] = await Promise.all([
    Product.find(f).populate("category", "name").populate("subcategory", "name").sort({ updatedAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Product.countDocuments(f),
  ]);
  // stock totals (optionally for a location)
  const loc = sp.get("location");
  const match: Record<string, unknown> = { product: { $in: items.map((p) => p._id) } };
  if (loc && loc !== "all") match.location = new Types.ObjectId(loc);
  const st = await Stock.aggregate([{ $match: match }, { $group: { _id: "$variant", qty: { $sum: "$qty" } } }]);
  const sm = new Map(st.map((s) => [String(s._id), s.qty]));
  // ?detail=1 (billing search): GST rate per variant and stock at every visible outlet
  const detail = sp.get("detail") === "1";
  const tax = detail ? await taxInfoFor(items) : null;
  const elsewhere = new Map<string, { location: string; name: string; qty: number }[]>();
  if (detail) {
    const vis = await visibleStockLocations(user);
    const names = new Map(vis.map((l) => [l._id, l.name]));
    const rows = await Stock.find({ product: { $in: items.map((p) => p._id) }, location: { $in: vis.map((l) => l._id) }, qty: { $gt: 0 } }).lean();
    for (const r of rows) {
      if (loc && String(r.location) === loc) continue;
      const k = String(r.variant);
      elsewhere.set(k, [...(elsewhere.get(k) || []), { location: String(r.location), name: names.get(String(r.location)) || "", qty: r.qty }]);
    }
  }
  return {
    total, page, limit,
    products: items.map((p) => {
      const sp = serializeProduct(p);
      const t = tax?.get(String(p._id));
      sp.variants = sp.variants.map((v: Record<string, any>) => ({ // eslint-disable-line @typescript-eslint/no-explicit-any
        ...v, stock: sm.get(String(v._id)) || 0,
        ...(detail ? {
          gstRate: t ? gstRateAt(t.slabs, (v.retailPrice || v.mrp || 0) * (1 - (v.discountPct || 0) / 100), p.taxInclusive !== false) : 0,
          elsewhere: elsewhere.get(String(v._id)) || [],
        } : {}),
      }));
      return { ...sp, stock: sp.variants.reduce((s: number, v: { stock: number }) => s + v.stock, 0) };
    }),
  };
}, { perm: ["products.view", "products.manage", "pos"] });

export const POST = route(async ({ req, user }) => {
  const d = await body<Record<string, any>>(req); // eslint-disable-line @typescript-eslint/no-explicit-any
  const s = await getSettings();
  const data = await prepareProduct(d, () => nextBarcode(s.barcodePrefix || "AV"), { discountLocked: user.role !== "admin", previous: null });
  await learnSelectOptions(data).catch(() => {});
  const p = await Product.create(data);
  // optional opening stock: { location, qty: { [index]: number } }
  if (d.openingStock?.location) {
    assertLocation(user, d.openingStock.location);
    const moves = p.variants.map((v, i) => ({ location: d.openingStock.location, product: p._id, variant: v._id, change: Number(d.openingStock.qty?.[i]) || 0,
      kind: "opening", refType: "Product", ref: p._id, note: "Opening stock", user: user.id }));
    await applyStock(moves.filter((m) => m.change > 0));
  }
  return { product: serializeProduct(p.toObject()) };
}, { perm: "products.manage" });
