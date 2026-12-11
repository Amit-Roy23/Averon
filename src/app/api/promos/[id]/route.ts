import { route, body, notFound } from "@/lib/api";
import { Promo } from "@/models";
import { cleanPromo } from "@/lib/validators";

export const PUT = route<{ id: string }>(async ({ req, params }) => {
  const d = cleanPromo(await body(req)); delete d._id; delete d.usedCount;
  const p = await Promo.findByIdAndUpdate(params.id, d, { new: true });
  if (!p) throw notFound();
  return { promo: p };
}, { perm: "promos.manage" });

export const DELETE = route<{ id: string }>(async ({ params }) => {
  await Promo.deleteOne({ _id: params.id });
  return { ok: true };
}, { perm: "promos.manage" });
