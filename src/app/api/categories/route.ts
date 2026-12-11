import { route, body } from "@/lib/api";
import { cleanAttrs } from "@/lib/validators";
import { Category } from "@/models";

export const GET = route(async () => ({ categories: await Category.find().populate("taxClass", "name").sort({ name: 1 }).lean() }));


export const POST = route(async ({ req }) => {
  const d = await body<Record<string, unknown>>(req);
  if (!d.parent) d.parent = null;
  if (!d.taxClass) delete d.taxClass;
  d.attributes = cleanAttrs(d.attributes);
  return { category: await Category.create(d) };
}, { perm: "categories.manage" });
