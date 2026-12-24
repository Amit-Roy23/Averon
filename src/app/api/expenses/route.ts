import { Types } from "mongoose";
import { route, body, bad, assertLocation, locationFilter } from "@/lib/api";
import { Expense, Location } from "@/models";
import { dayRange, round2, ymd } from "@/lib/format";
import { cleanExpense } from "@/lib/expenses";

/** Expenses list with totals. Operators see their own store's expenses. */
export const GET = route(async ({ req, user }) => {
  const sp = req.nextUrl.searchParams;
  const locs = await locationFilter(user, sp.get("location"));
  const f: Record<string, unknown> = {};
  if (locs) f.location = { $in: locs.map((l) => new Types.ObjectId(l)) };
  const from = sp.get("from") || ymd(new Date()), to = sp.get("to") || from;
  const r = dayRange(from, to);
  f.date = { $gte: r.start, $lte: r.end };
  const status = sp.get("status");
  const all = await Expense.find(f).populate("location", "name code").sort({ date: -1, createdAt: -1 }).limit(1000).lean();
  const sum = (xs: typeof all) => round2(xs.reduce((a, e) => a + e.amount, 0));
  const pending = all.filter((e) => e.status === "pending"), cleared = all.filter((e) => e.status === "cleared");
  const byCategory = Object.entries(all.filter((e) => e.status !== "rejected").reduce((m: Record<string, number>, e) => ({ ...m, [e.category]: (m[e.category] || 0) + e.amount }), {}))
    .map(([category, amount]) => ({ category, amount: round2(amount) })).sort((a, b) => b.amount - a.amount);
  return {
    expenses: status && status !== "all" ? all.filter((e) => e.status === status) : all,
    totals: { pending: sum(pending), pendingCount: pending.length, cleared: sum(cleared), clearedCount: cleared.length, total: sum([...pending, ...cleared]), byCategory },
  };
}, { perm: "expenses" });

export const POST = route(async ({ req, user }) => {
  const d = cleanExpense(await body(req));
  assertLocation(user, d.location);
  const loc = await Location.findById(d.location).select("_id").lean();
  if (!loc) throw bad("Select a store or godown");
  const e = await Expense.create({ ...d, createdBy: user.id, createdByName: user.name, status: "pending" });
  return { expense: e };
}, { perm: "expenses" });
