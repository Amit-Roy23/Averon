import { Types } from "mongoose";
import { route, locationFilter } from "@/lib/api";
import { StockLedger, Product } from "@/models";
import { dayRange } from "@/lib/format";
import { mapToObj } from "@/lib/catalog";

export const GET = route(async ({ req, user }) => {
  const sp = req.nextUrl.searchParams;
  const locs = await locationFilter(user, sp.get("location"));
  const f: Record<string, unknown> = {};
  if (locs) f.location = { $in: locs.map((l) => new Types.ObjectId(l)) };
  if (sp.get("variant")) f.variant = new Types.ObjectId(sp.get("variant")!);
  if (sp.get("product")) f.product = new Types.ObjectId(sp.get("product")!);
  if (sp.get("kind")) f.kind = sp.get("kind");
  if (sp.get("from")) { const r = dayRange(sp.get("from")!, sp.get("to") || undefined); f.createdAt = { $gte: r.start, $lte: r.end }; }
  const rows = await StockLedger.find(f).populate("location", "name").populate("user", "name").sort({ createdAt: -1 }).limit(Math.min(1000, Number(sp.get("limit")) || 300)).lean();
  const prods = await Product.find({ _id: { $in: [...new Set(rows.map((r) => String(r.product)))] } }).select("name variants").lean();
  const pm = new Map(prods.map((p) => [String(p._id), p]));
  return {
    entries: rows.map((r) => {
      const p = pm.get(String(r.product)); const v = p?.variants.find((x) => String(x._id) === String(r.variant));
      return { ...r, name: p?.name, barcode: v?.barcode, attrs: mapToObj(v?.attrs) };
    }),
  };
}, { perm: "inventory.view" });
