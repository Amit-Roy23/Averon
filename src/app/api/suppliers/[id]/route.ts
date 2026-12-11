import { route, body, notFound } from "@/lib/api";
import { Supplier } from "@/models";

export const PUT = route<{ id: string }>(async ({ req, params }) => {
  const d = await body<Record<string, unknown>>(req); delete d._id;
  const s = await Supplier.findByIdAndUpdate(params.id, d, { new: true });
  if (!s) throw notFound();
  return { supplier: s };
}, { perm: "suppliers.manage" });
