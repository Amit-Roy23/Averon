import { route } from "@/lib/api";
import { Product } from "@/models";

/** Is this barcode / item code already used by another product? */
export const GET = route(async ({ req }) => {
  const sp = req.nextUrl.searchParams;
  const code = (sp.get("code") || "").trim();
  if (!code) return { exists: false };
  const p = await Product.findOne({ "variants.barcode": code }).select("name variants.barcode variants._id").lean();
  if (!p || String(p._id) === sp.get("exclude")) return { exists: false };
  return { exists: true, product: { _id: String(p._id), name: p.name } };
}, { perm: ["products.manage", "purchases.manage"] });
