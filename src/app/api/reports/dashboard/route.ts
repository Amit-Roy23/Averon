import { Types } from "mongoose";
import { route, locationFilter } from "@/lib/api";
import { Sale, Purchase, Transfer, CreditNote } from "@/models";
import { buildSummary, lowStock } from "@/lib/reports";
import { dayRange, ymd, round2 } from "@/lib/format";

export const GET = route(async ({ req, user }) => {
  const locs = await locationFilter(user, req.nextUrl.searchParams.get("location"));
  const today = ymd();
  const { start, end } = dayRange(today);
  const summary = await buildSummary({ start, end, locations: locs });
  // last 14 days trend
  const from = ymd(new Date(Date.now() - 13 * 86400000));
  const r = dayRange(from, today);
  const m: Record<string, unknown> = { status: "completed", createdAt: { $gte: r.start, $lte: r.end } };
  if (locs) m.location = { $in: locs.map((l) => new Types.ObjectId(l)) };
  const tz = process.env.APP_TIMEZONE || "Asia/Kolkata";
  const trendRaw = await Sale.aggregate([
    { $match: m },
    { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: tz } }, sales: { $sum: "$totals.grandTotal" }, invoices: { $sum: 1 } } },
  ]);
  const tm = new Map(trendRaw.map((t) => [t._id, t]));
  const trend = Array.from({ length: 14 }, (_, i) => {
    const d = ymd(new Date(Date.now() - (13 - i) * 86400000));
    return { date: d, sales: round2(tm.get(d)?.sales || 0), invoices: tm.get(d)?.invoices || 0 };
  });
  const lf = locs ? { location: { $in: locs.map((l) => new Types.ObjectId(l)) } } : {};
  const recent = await Sale.find(lf).select("number createdAt customerSnapshot.name totals.grandTotal status createdByName").sort({ createdAt: -1 }).limit(8).lean();
  const tf: Record<string, unknown> = { status: "pending" };
  if (locs) tf.$or = [{ to: { $in: locs.map((l) => new Types.ObjectId(l)) } }, { from: { $in: locs.map((l) => new Types.ObjectId(l)) } }];
  const pendingTransfers = await Transfer.countDocuments(tf);
  let payables: { count: number; amount: number } | null = null;
  if (user.role !== "operator") {
    const [p] = await Purchase.aggregate([{ $match: { ...lf, paymentStatus: { $in: ["unpaid", "partial"] } } },
      { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: { $subtract: ["$total", "$paidAmount"] } } } }]);
    payables = { count: p?.count || 0, amount: round2(p?.amount || 0) };
  }
  const [cn] = await CreditNote.aggregate([{ $match: { ...lf, status: "active" } }, { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: "$balance" } } }]);
  // month to date
  const monthStart = today.slice(0, 8) + "01";
  const mr = dayRange(monthStart, today);
  const [mtd] = await Sale.aggregate([{ $match: { ...lf, status: "completed", createdAt: { $gte: mr.start, $lte: mr.end } } }, { $group: { _id: null, sales: { $sum: "$totals.grandTotal" }, invoices: { $sum: 1 } } }]);
  return {
    today: summary, trend, recent, pendingTransfers, payables,
    openCreditNotes: { count: cn?.count || 0, amount: round2(cn?.amount || 0) },
    mtd: { sales: round2(mtd?.sales || 0), invoices: mtd?.invoices || 0 },
    lowStock: await lowStock(locs, 8),
  };
});
