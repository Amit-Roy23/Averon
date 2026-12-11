import { route, body, bad, notFound } from "@/lib/api";
import { Category, Product } from "@/models";
import { cleanAttrs } from "@/lib/validators";

export const PUT = route<{ id: string }>(async ({ req, params }) => {
  const d = await body<Record<string, unknown>>(req);
  if (d.parent === "" || d.parent === undefined) d.parent = null;
  if (d.parent && String(d.parent) === params.id) throw bad("A category cannot be its own parent");
  if (!d.taxClass) { delete d.taxClass; d.$unset = { taxClass: 1 }; }
  if (d.attributes) d.attributes = cleanAttrs(d.attributes);
  delete d._id;
  const c = await Category.findByIdAndUpdate(params.id, d, { new: true });
  if (!c) throw notFound();
  return { category: c };
}, { perm: "categories.manage" });

export const DELETE = route<{ id: string }>(async ({ params }) => {
  if (await Category.exists({ parent: params.id })) throw bad("Delete or move its sub-categories first");
  if (await Product.exists({ $or: [{ category: params.id }, { subcategory: params.id }] })) throw bad("Category has products. Deactivate it instead.");
  await Category.deleteOne({ _id: params.id });
  return { ok: true };
}, { perm: "categories.manage" });
