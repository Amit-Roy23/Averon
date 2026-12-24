import { route, body, bad } from "@/lib/api";
import { Promo } from "@/models";
import { cleanPromo } from "@/lib/validators";
import { saveOffer } from "@/lib/offers";

export const PUT = route<{ id: string }>(async ({ req, params, user }) => {
  const d = cleanPromo(await body(req));
  for (const k of ["_id", "usedCount", "status", "history", "approvedBy", "approvedByName", "approvedAt", "createdBy", "createdByName", "createdAt", "updatedAt"]) delete d[k];
  return { promo: await saveOffer("promo", user, d, params.id) };
}, { perm: "promos.manage" });

export const DELETE = route<{ id: string }>(async ({ params, user }) => {
  const p = await Promo.findById(params.id);
  if (!p) return { ok: true };
  if (user.role !== "admin" && (p.status === "approved" || p.status === "paused")) throw bad("An approved promo code can only be removed by the administrator");
  await p.deleteOne();
  return { ok: true };
}, { perm: "promos.manage" });
