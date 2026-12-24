import { route, body, bad, notFound, assertLocation } from "@/lib/api";
import { CreditNote } from "@/models";

/** Manager / admin approves or rejects a pending counter request. */
export const POST = route<{ id: string }>(async ({ req, params, user }) => {
  const { action } = await body<{ action: "approve" | "reject" }>(req);
  const cn = await CreditNote.findById(params.id);
  if (!cn) throw notFound();
  if (cn.approval?.status !== "pending") throw bad("This request is no longer pending");
  if (cn.approval.location) assertLocation(user, String(cn.approval.location));
  if (action === "approve" && (cn.status !== "active" || cn.balance <= 0)) throw bad("Credit note is not active");
  cn.approval.status = action === "approve" ? "approved" : "rejected";
  cn.approval.decidedBy = user.id as never; cn.approval.decidedByName = user.name; cn.approval.decidedAt = new Date();
  await cn.save();
  return { status: cn.approval.status };
}, { perm: "cn.approve" });
