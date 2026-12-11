import { route, body, bad, notFound, forbidden, allowedLocations } from "@/lib/api";
import { Transfer } from "@/models";
import { moveStock } from "@/lib/transfers";
import { can } from "@/lib/constants";

export const PUT = route<{ id: string }>(async ({ req, params, user }) => {
  const { action, note } = await body<{ action: "approve" | "reject" | "cancel"; note?: string }>(req);
  const t = await Transfer.findById(params.id);
  if (!t) throw notFound();
  if (t.status !== "pending") throw bad(`Transfer is already ${t.status}`);
  if (action === "cancel") {
    const allowed = allowedLocations(user);
    if (String(t.requestedBy) !== user.id && !can(user.role, "transfers.approve")) throw forbidden();
    if (allowed && !allowed.includes(String(t.to))) throw forbidden();
    t.status = "cancelled";
  } else {
    if (!can(user.role, "transfers.approve")) throw forbidden("Only a manager or admin can approve transfers");
    if (action === "approve") await moveStock(t._id, t.number, t.from, t.to, t.items as never, user.id);
    t.status = action === "approve" ? "approved" : "rejected";
  }
  t.decidedBy = user.id as never; t.decidedByName = user.name; t.decidedAt = new Date(); t.decisionNote = note;
  await t.save();
  return { ok: true };
}, { perm: ["transfers.request", "transfers.approve"] });
