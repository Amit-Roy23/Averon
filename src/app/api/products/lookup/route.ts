import { route, bad, notFound, activeLocation } from "@/lib/api";
import { Product, Stock } from "@/models";
import { taxInfoFor, serializeProduct } from "@/lib/catalog";

/** Barcode → product, variant, price, GST slabs & stock at a location */
export const GET = route(async ({ req, user }) => {
  const code = req.nextUrl.searchParams.get("barcode")?.trim();
  if (!code) throw bad("Barcode is required");
  const location = req.nextUrl.searchParams.get("location") || (await activeLocation(user));
  const p = await Product.findOne({ "variants.barcode": code }).lean();
  if (!p) throw notFound(`No product found for barcode ${code}`);
  const v = p.variants.find((x) => x.barcode === code)!;
  const tax = (await taxInfoFor([p])).get(String(p._id))!;
  const st = location ? await Stock.findOne({ location, variant: v._id }).lean() : null;
  const sp = serializeProduct(p);
  return { product: sp, variant: sp.variants.find((x: { barcode: string }) => x.barcode === code), slabs: tax.slabs, hsn: tax.hsn, stock: st?.qty ?? 0, active: p.active && v.active };
}, { perm: ["pos", "products.view", "purchases.manage", "transfers.request"] });
