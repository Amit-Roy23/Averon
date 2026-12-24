import { route, body, bad, notFound, forbidden, assertLocation } from "@/lib/api";
import { Expense } from "@/models";
import { can } from "@/lib/constants";
import { cleanExpense } from "@/lib/expenses";

/** Edit a pending expense: the person who entered it, or anyone who can clear expenses. */
export const PUT = route<{ id: string }>(async ({ req, params, user }) => {
  const e = await Expense.findById(params.id);
  if (!e) throw notFound();
  assertLocation(user, String(e.location));
  if (e.status !== "pending") throw bad("Only pending expenses can be edited");
  if (String(e.createdBy) !== user.id && !can(user.role, "expenses.clear")) throw forbidden("You can edit only your own expenses");
  const d = cleanExpense({ ...e.toObject(), ...(await body(req)) });
  assertLocation(user, d.location);
  Object.assign(e, d);
  await e.save();
  return { expense: e };
}, { perm: "expenses" });

/** Delete: pending ones by their creator or a manager; cleared ones only by the administrator. */
export const DELETE = route<{ id: string }>(async ({ params, user }) => {
  const e = await Expense.findById(params.id);
  if (!e) throw notFound();
  assertLocation(user, String(e.location));
  if (e.status === "cleared" && user.role !== "admin") throw forbidden("Only the administrator can delete a cleared expense");
  if (e.status === "pending" && String(e.createdBy) !== user.id && !can(user.role, "expenses.clear")) throw forbidden("You can delete only your own expenses");
  await e.deleteOne();
  return { ok: true };
}, { perm: "expenses" });
