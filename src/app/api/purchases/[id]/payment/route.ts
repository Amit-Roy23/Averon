import { route, body, bad, notFound, assertLocation } from "@/lib/api";
import { Purchase } from "@/models";
import { round2 } from "@/lib/format";

export const POST = route<{ id: string }>(async ({ req, params, user }) => {
  const d = await body<{ amount: number; mode?: string; reference?: string; date?: string }>(req);
  const p = await Purchase.findById(params.id);
  if (!p) throw notFound();
  assertLocation(user, String(p.location));
  const amount = round2(Number(d.amount) || 0);
  const due = round2((p.total || 0) - (p.paidAmount || 0));
  if (amount <= 0) throw bad("Enter a valid amount");
  if (amount > due + 0.01) throw bad(`Amount exceeds the outstanding balance of ₹${due}`);
  p.payments.push({ date: d.date ? new Date(d.date) : new Date(), amount, mode: d.mode || "bank", reference: d.reference, user: user.id as never });
  p.paidAmount = round2((p.paidAmount || 0) + amount);
  p.paymentStatus = p.paidAmount >= (p.total || 0) - 0.01 ? "paid" : "partial";
  await p.save();
  return { ok: true };
}, { perm: "purchases.manage" });
