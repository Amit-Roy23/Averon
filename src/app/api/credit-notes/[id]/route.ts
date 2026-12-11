import { route, bad, notFound, forbidden, assertLocation } from "@/lib/api";
import { CreditNote, Sale } from "@/models";
import { applyStock } from "@/lib/stock";

export const GET = route<{ id: string }>(async ({ params, user }) => {
  const cn = await CreditNote.findById(params.id).populate("location").lean();
  if (!cn) throw notFound();
  assertLocation(user, String((cn.location as { _id: unknown })._id));
  return { creditNote: cn };
}, { perm: ["returns", "sales.view"] });

/** Admin: cancel an unused credit note – items go back to the invoice and out of stock again. */
export const DELETE = route<{ id: string }>(async ({ params, user }) => {
  if (user.role !== "admin") throw forbidden("Only the administrator can cancel credit notes");
  const cn = await CreditNote.findById(params.id);
  if (!cn) throw notFound();
  if (cn.status === "cancelled") throw bad("Already cancelled");
  if ((cn.redemptions || []).length) throw bad("This credit note has already been used and cannot be cancelled");
  await applyStock(cn.items.map((i) => ({ location: cn.location, product: i.product!, variant: i.variant!, change: -(i.qty || 0), kind: "adjustment",
    name: i.name ?? undefined, refType: "CreditNote", ref: cn._id, refNo: cn.number, note: "Credit note cancelled", user: user.id })), { allowNegative: true });
  for (const i of cn.items) await Sale.updateOne({ _id: cn.sale, "items._id": i.saleItem }, { $inc: { "items.$.returnedQty": -(i.qty || 0) } });
  cn.status = "cancelled"; cn.balance = 0;
  await cn.save();
  return { ok: true };
}, { perm: "returns" });
