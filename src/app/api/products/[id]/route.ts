import { route, body, bad, notFound } from "@/lib/api";
import { Product, Stock, StockLedger } from "@/models";
import { prepareProduct, learnSelectOptions } from "@/lib/validators";
import { nextBarcode } from "@/lib/counters";
import { getSettings } from "@/lib/settings";
import { serializeProduct, taxInfoFor } from "@/lib/catalog";

export const GET = route<{ id: string }>(async ({ params }) => {
  const p = await Product.findById(params.id).populate("category", "name attributes").populate("subcategory", "name attributes").lean();
  if (!p) throw notFound();
  const stock = await Stock.find({ product: p._id }).populate("location", "name type").lean();
  const tax = (await taxInfoFor([{ ...p, category: (p.category as { _id: unknown })?._id, subcategory: (p.subcategory as { _id: unknown } | undefined)?._id }])).get(String(p._id));
  return { product: serializeProduct(p), stock, tax };
}, { perm: ["products.view", "products.manage"] });

export const PUT = route<{ id: string }>(async ({ req, params, user }) => {
  const d = await body<Record<string, any>>(req); // eslint-disable-line @typescript-eslint/no-explicit-any
  const cur = await Product.findById(params.id);
  if (!cur) throw notFound();
  const s = await getSettings();
  const data = await prepareProduct(d, () => nextBarcode(s.barcodePrefix || "AV"), { discountLocked: user.role !== "admin", previous: cur });
  await learnSelectOptions(data).catch(() => {});
  // removed variants must not have stock or history
  const keep = new Set(data.variants.filter((v) => "_id" in v).map((v) => String((v as { _id: unknown })._id)));
  for (const v of cur.variants) {
    if (keep.has(String(v._id))) continue;
    if (await StockLedger.exists({ variant: v._id })) throw bad(`Variant ${v.barcode} has stock history. Mark it inactive instead of removing.`);
  }
  cur.set(data);
  await cur.save();
  return { product: serializeProduct(cur.toObject()) };
}, { perm: "products.manage" });
