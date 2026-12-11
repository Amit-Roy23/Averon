import { Types } from "mongoose";
import { route, escapeRegex, forbidden, allowedLocations } from "@/lib/api";
import { Stock, Location, Product } from "@/models";
import { mapToObj } from "@/lib/catalog";
import { lowStock } from "@/lib/reports";

/** Stock list for a location (operators: own store + godowns) */
export const GET = route(async ({ req, user }) => {
  const sp = req.nextUrl.searchParams;
  const loc = sp.get("location");
  const allowed = allowedLocations(user);
  if (sp.get("low")) return { items: await lowStock(allowed ?? (loc && loc !== "all" ? [loc] : null), 500) };
  let locIds: string[] | null = null;
  if (loc && loc !== "all") {
    if (allowed && !allowed.includes(loc)) {
      const l = await Location.findById(loc).lean();
      if (l?.type !== "godown") throw forbidden("You can only view stock of your store and godowns");
    }
    locIds = [loc];
  } else if (allowed) {
    const g = await Location.find({ type: "godown" }).select("_id").lean();
    locIds = [...allowed, ...g.map((x) => String(x._id))];
  }
  const q = sp.get("q")?.trim();
  const conds: Record<string, unknown>[] = [];
  if (q) { const r = new RegExp(escapeRegex(q), "i"); conds.push({ $or: [{ name: r }, { articleNo: r }, { brand: r }, { "variants.barcode": q }] }); }
  const cat = sp.get("category");
  if (cat) conds.push({ $or: [{ category: cat }, { subcategory: cat }] });
  const pf = conds.length ? { $and: conds } : {};
  const products = Object.keys(pf).length ? await Product.find(pf).select("_id").limit(2000).lean() : null;
  const match: Record<string, unknown> = {};
  if (locIds) match.location = { $in: locIds.map((x) => new Types.ObjectId(x)) };
  if (products) match.product = { $in: products.map((p) => p._id) };
  if (sp.get("inStock")) match.qty = { $gt: 0 };
  const limit = Math.min(500, Number(sp.get("limit")) || 200);
  const rows = await Stock.find(match).populate("location", "name type").sort({ updatedAt: -1 }).limit(limit).lean();
  const prods = await Product.find({ _id: { $in: [...new Set(rows.map((r) => String(r.product)))] } }).populate("category", "name").lean();
  const pm = new Map(prods.map((p) => [String(p._id), p]));
  const items = rows.map((r) => {
    const p = pm.get(String(r.product));
    const v = p?.variants.find((x) => String(x._id) === String(r.variant));
    return {
      _id: String(r._id), location: r.location, qty: r.qty, product: String(r.product), variant: String(r.variant),
      name: p?.name, articleNo: p?.articleNo, category: (p?.category as { name?: string })?.name, reorderLevel: p?.reorderLevel || 0,
      barcode: v?.barcode, attrs: mapToObj(v?.attrs), mrp: v?.mrp, retailPrice: v?.retailPrice, costPrice: user.role === "operator" ? undefined : v?.costPrice,
    };
  });
  const value = user.role === "operator" ? undefined : items.reduce((s, i) => s + (i.costPrice || 0) * Math.max(0, i.qty), 0);
  return { items, value };
}, { perm: "inventory.view" });
