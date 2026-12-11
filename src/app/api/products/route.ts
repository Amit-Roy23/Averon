import { Types } from "mongoose";
import { route, body, escapeRegex, assertLocation } from "@/lib/api";
import { Product, Stock, Category } from "@/models";
import { prepareProduct } from "@/lib/validators";
import { nextBarcode } from "@/lib/counters";
import { getSettings } from "@/lib/settings";
import { applyStock } from "@/lib/stock";
import { serializeProduct } from "@/lib/catalog";

export const GET = route(async ({ req }) => {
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
  return {
    total, page, limit,
    products: items.map((p) => {
      const sp = serializeProduct(p);
      sp.variants = sp.variants.map((v: Record<string, unknown>) => ({ ...v, stock: sm.get(String(v._id)) || 0 }));
      return { ...sp, stock: sp.variants.reduce((s: number, v: { stock: number }) => s + v.stock, 0) };
    }),
  };
}, { perm: ["products.view", "products.manage", "pos"] });

export const POST = route(async ({ req, user }) => {
  const d = await body<Record<string, any>>(req); // eslint-disable-line @typescript-eslint/no-explicit-any
  const s = await getSettings();
  const data = await prepareProduct(d, () => nextBarcode(s.barcodePrefix || "AV"));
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
