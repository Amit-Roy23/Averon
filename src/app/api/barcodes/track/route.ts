import { Types } from "mongoose";
import { route, bad, notFound } from "@/lib/api";
import { Product, Stock, StockLedger, Category } from "@/models";
import { mapToObj, taxInfoFor } from "@/lib/catalog";
import { visibleStockLocations, gstRateAt } from "@/lib/inventory";

const LINK: Record<string, string> = { Sale: "/sales/", Purchase: "/purchases/", CreditNote: "/returns/", Transfer: "/transfers?id=", Product: "/products/" };

/** Barcode → item details, outlet-wise stock and complete movement history. */
export const GET = route(async ({ req, user }) => {
  const code = req.nextUrl.searchParams.get("code")?.trim();
  if (!code) throw bad("Enter or scan a barcode");
  const p = await Product.findOne({ "variants.barcode": code }).lean();
  if (!p) throw notFound(`No item found with barcode ${code}`);
  const v = p.variants.find((x) => x.barcode === code)!;
  const [cat, sub] = await Promise.all([
    Category.findById(p.category).select("name").lean(),
    p.subcategory ? Category.findById(p.subcategory).select("name").lean() : null,
  ]);
  const t = (await taxInfoFor([p])).get(String(p._id))!;
  const locations = await visibleStockLocations(user);
  const locIds = locations.map((l) => new Types.ObjectId(l._id));
  const stock = await Stock.find({ variant: v._id, location: { $in: locIds } }).lean();
  const qty = new Map(stock.map((s) => [String(s.location), s.qty]));
  const ledger = await StockLedger.find({ variant: v._id, location: { $in: locIds } }).populate("location", "name").populate("user", "name")
    .sort({ createdAt: -1 }).limit(500).lean();
  const totals: Record<string, number> = {};
  for (const e of ledger) totals[e.kind] = (totals[e.kind] || 0) + e.change;
  const price = v.retailPrice || v.mrp || 0;
  return {
    product: {
      _id: String(p._id), name: p.name, articleNo: p.articleNo, brand: p.brand, branded: p.branded, category: cat?.name, subcategory: sub?.name,
      attrs: mapToObj(p.attrs), hsn: t.hsn, taxClass: t.taxClassName, taxInclusive: p.taxInclusive !== false, reorderLevel: p.reorderLevel || 0, active: p.active,
      variants: p.variants.map((x) => ({ _id: String(x._id), barcode: x.barcode, attrs: mapToObj(x.attrs) })),
    },
    variant: {
      _id: String(v._id), barcode: v.barcode, attrs: mapToObj(v.attrs), mrp: v.mrp, retailPrice: v.retailPrice, wholesalePrice: v.wholesalePrice,
      discountPct: v.discountPct || 0, costPrice: user.role === "operator" ? undefined : v.costPrice, active: v.active !== false,
      gstRate: gstRateAt(t.slabs, price * (1 - (v.discountPct || 0) / 100), p.taxInclusive !== false),
    },
    stock: locations.map((l) => ({ ...l, qty: qty.get(l._id) || 0 })),
    totalStock: stock.reduce((a, s) => a + s.qty, 0),
    totals,
    history: ledger.map((e) => ({
      _id: String(e._id), at: e.createdAt, kind: e.kind, change: e.change, balance: e.balance, location: (e.location as { name?: string })?.name,
      refNo: e.refNo, note: e.note, user: (e.user as { name?: string })?.name,
      link: e.ref && e.refType && LINK[e.refType] ? LINK[e.refType] + String(e.ref) : undefined,
    })),
  };
}, { perm: "inventory.view" });
