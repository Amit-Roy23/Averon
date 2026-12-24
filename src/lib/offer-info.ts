import { Types } from "mongoose";
import { Product, Stock } from "@/models";
import { taxInfoFor, serializeProduct, variantLabel } from "./catalog";

/** Gift reward variants with everything the billing screen needs (same shape as a barcode lookup). */
export async function giftRewardInfo(variantIds: string[], location?: string) {
  const idsU = [...new Set(variantIds)].filter((x) => Types.ObjectId.isValid(x));
  const out = new Map<string, Record<string, unknown>>();
  if (!idsU.length) return out;
  const prods = await Product.find({ "variants._id": { $in: idsU.map((x) => new Types.ObjectId(x)) } }).lean();
  const tax = await taxInfoFor(prods);
  const stock = location ? await Stock.find({ location, variant: { $in: idsU.map((x) => new Types.ObjectId(x)) } }).lean() : [];
  for (const p of prods) {
    const sp = serializeProduct(p);
    for (const v of sp.variants) {
      if (!idsU.includes(v._id)) continue;
      const t = tax.get(String(p._id))!;
      out.set(v._id, {
        product: sp, variant: v, slabs: t.slabs, hsn: t.hsn, label: variantLabel(p, p.variants.find((x) => String(x._id) === v._id)!),
        stock: stock.find((s) => String(s.variant) === v._id)?.qty ?? 0, active: p.active && v.active !== false,
      });
    }
  }
  return out;
}
