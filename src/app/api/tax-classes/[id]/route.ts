import { route, body, bad, notFound } from "@/lib/api";
import { TaxClass, Category, Product } from "@/models";
import { taxClassSchema as schema } from "@/lib/validators";

export const PUT = route<{ id: string }>(async ({ req, params }) => {
  const d = schema.parse(await body(req));
  const t = await TaxClass.findByIdAndUpdate(params.id, d, { new: true });
  if (!t) throw notFound();
  return { taxClass: t };
}, { perm: "settings.manage" });

export const DELETE = route<{ id: string }>(async ({ params }) => {
  if (await Category.exists({ taxClass: params.id }) || await Product.exists({ taxClass: params.id })) throw bad("This GST class is in use by categories or products");
  await TaxClass.deleteOne({ _id: params.id });
  return { ok: true };
}, { perm: "settings.manage" });
