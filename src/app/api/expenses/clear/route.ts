import { Types } from "mongoose";
import { route, body, bad, locationFilter } from "@/lib/api";
import { Expense } from "@/models";

/** Clear (approve / settle) or reject pending expenses, one or many at a time. */
export const POST = route(async ({ req, user }) => {
  const d = await body<{ ids?: string[]; action?: "clear" | "reject" | "reopen"; note?: string }>(req);
  const ids = (d.ids || []).filter((x) => Types.ObjectId.isValid(x));
  if (!ids.length) throw bad("Select the expenses to clear");
  const action = d.action || "clear";
  if (action === "reject" && !String(d.note || "").trim()) throw bad("Give a reason for rejecting");
  const f: Record<string, unknown> = { _id: { $in: ids.map((x) => new Types.ObjectId(x)) }, status: action === "reopen" ? { $in: ["cleared", "rejected"] } : "pending" };
  const locs = await locationFilter(user, null);
  if (locs) f.location = { $in: locs.map((l) => new Types.ObjectId(l)) };
  if (action === "reopen" && user.role !== "admin") throw bad("Only the administrator can reopen expenses");
  const set = action === "reopen"
    ? { $set: { status: "pending" }, $unset: { clearedBy: 1, clearedByName: 1, clearedAt: 1, clearNote: 1 } }
    : { $set: { status: action === "clear" ? "cleared" : "rejected", clearedBy: user.id, clearedByName: user.name, clearedAt: new Date(), clearNote: String(d.note || "").trim() } };
  const r = await Expense.updateMany(f, set);
  return { updated: r.modifiedCount };
}, { perm: "expenses.clear" });
