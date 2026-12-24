import { route, body, bad } from "@/lib/api";
import { Discount } from "@/models";
import { cleanDiscount, saveOffer } from "@/lib/offers";

export const PUT = route<{ id: string }>(async ({ req, params, user }) => ({ discount: await saveOffer("discount", user, cleanDiscount(await body(req)), params.id) }), { perm: "promos.manage" });

export const DELETE = route<{ id: string }>(async ({ params, user }) => {
  const d = await Discount.findById(params.id);
  if (!d) return { ok: true };
  if (user.role !== "admin" && (d.status === "approved" || d.status === "paused")) throw bad("An approved discount can only be removed by the administrator (or ask the admin to pause it)");
  await d.deleteOne();
  return { ok: true };
}, { perm: "promos.manage" });
