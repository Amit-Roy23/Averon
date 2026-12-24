import { Types } from "mongoose";
import { Sale, CreditNote, Purchase, Location, Stock, Product, Expense } from "@/models";
import { inr, round2, fmtDate } from "./format";
import { PAYMENT_LABEL } from "./constants";

export type SummaryFilter = { start: Date; end: Date; locations: string[] | null; operator?: string };

const oid = (s: string) => new Types.ObjectId(s);

export async function buildSummary(f: SummaryFilter) {
  const match: Record<string, unknown> = { createdAt: { $gte: f.start, $lte: f.end } };
  if (f.locations) match.location = { $in: f.locations.map(oid) };
  if (f.operator) match.createdBy = oid(f.operator);
  const done = { ...match, status: "completed" };

  const [totals] = await Sale.aggregate([
    { $match: done },
    { $group: {
      _id: null, invoices: { $sum: 1 }, sales: { $sum: "$totals.grandTotal" }, taxable: { $sum: "$totals.taxable" },
      tax: { $sum: "$totals.tax" }, cgst: { $sum: "$totals.cgst" }, sgst: { $sum: "$totals.sgst" }, igst: { $sum: "$totals.igst" },
      qty: { $sum: "$totals.qty" },
      discount: { $sum: { $add: [{ $ifNull: ["$totals.itemDiscount", 0] }, { $ifNull: ["$totals.customerDiscount", 0] }, { $ifNull: ["$totals.promoDiscount", 0] }] } },
      b2b: { $sum: { $cond: [{ $eq: ["$saleType", "b2b"] }, "$totals.grandTotal", 0] } },
    } },
  ]);
  const byPayment = await Sale.aggregate([
    { $match: done }, { $unwind: "$payments" },
    { $group: { _id: "$payments.mode", amount: { $sum: "$payments.amount" } } }, { $sort: { amount: -1 } },
  ]);
  const change = await Sale.aggregate([{ $match: done }, { $group: { _id: null, c: { $sum: "$changeReturned" } } }]);
  const byLocation = await Sale.aggregate([
    { $match: done },
    { $group: { _id: "$location", invoices: { $sum: 1 }, sales: { $sum: "$totals.grandTotal" } } },
    { $lookup: { from: "locations", localField: "_id", foreignField: "_id", as: "loc" } },
    { $project: { invoices: 1, sales: 1, name: { $arrayElemAt: ["$loc.name", 0] } } }, { $sort: { sales: -1 } },
  ]);
  const byOperator = await Sale.aggregate([
    { $match: done },
    { $group: { _id: "$createdBy", name: { $first: "$createdByName" }, invoices: { $sum: 1 }, sales: { $sum: "$totals.grandTotal" }, qty: { $sum: "$totals.qty" } } },
    { $sort: { sales: -1 } },
  ]);
  const bySalesperson = await Sale.aggregate([
    { $match: done }, { $unwind: "$items" },
    { $group: {
      _id: { $ifNull: ["$items.salesperson", "$salesperson"] },
      name: { $first: { $ifNull: ["$items.salespersonName", { $ifNull: ["$salespersonName", "Unassigned"] }] } },
      qty: { $sum: "$items.qty" }, sales: { $sum: "$items.total" }, invoices: { $addToSet: "$_id" },
    } },
    { $project: { name: 1, qty: 1, sales: 1, invoices: { $size: "$invoices" } } }, { $sort: { sales: -1 } },
  ]);
  const topItems = await Sale.aggregate([
    { $match: done }, { $unwind: "$items" },
    { $group: { _id: "$items.name", qty: { $sum: "$items.qty" }, sales: { $sum: "$items.total" } } },
    { $sort: { sales: -1 } }, { $limit: 10 },
  ]);
  const cancelled = await Sale.countDocuments({ ...match, status: "cancelled" });

  const cnMatch: Record<string, unknown> = { createdAt: { $gte: f.start, $lte: f.end }, status: { $ne: "cancelled" } };
  if (f.locations) cnMatch.location = { $in: f.locations.map(oid) };
  if (f.operator) cnMatch.createdBy = oid(f.operator);
  const [returns] = await CreditNote.aggregate([{ $match: cnMatch }, { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: "$amount" } } }]);

  let purchases: { count: number; amount: number } | null = null;
  if (!f.operator) {
    const pm: Record<string, unknown> = { createdAt: { $gte: f.start, $lte: f.end } };
    if (f.locations) pm.location = { $in: f.locations.map(oid) };
    const [p] = await Purchase.aggregate([{ $match: pm }, { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: "$total" } } }]);
    purchases = { count: p?.count || 0, amount: round2(p?.amount || 0) };
  }

  // shop expenses (pending + cleared; rejected ones are ignored)
  const em: Record<string, unknown> = { date: { $gte: f.start, $lte: f.end }, status: { $ne: "rejected" } };
  if (f.locations) em.location = { $in: f.locations.map(oid) };
  if (f.operator) em.createdBy = oid(f.operator);
  const expAgg = await Expense.aggregate([{ $match: em }, { $group: { _id: { c: "$category", m: "$mode", s: "$status" }, amount: { $sum: "$amount" }, count: { $sum: 1 } } }]);
  const expSum = (fn: (g: { _id: { c: string; m: string; s: string } }) => boolean) => round2(expAgg.filter(fn).reduce((a, g) => a + g.amount, 0));
  const expenses = {
    count: expAgg.reduce((a, g) => a + g.count, 0), amount: expSum(() => true), cash: expSum((g) => g._id.m === "cash"),
    pending: expSum((g) => g._id.s === "pending"),
    byCategory: Object.entries(expAgg.reduce((m: Record<string, number>, g) => ({ ...m, [g._id.c]: (m[g._id.c] || 0) + g.amount }), {} as Record<string, number>)).map(([category, amount]) => ({ category, amount: round2(amount as number) })).sort((a, b) => b.amount - a.amount),
  };
  const cnRedeemed = byPayment.find((p) => p._id === "credit_note")?.amount || 0;
  const cashSales = round2((byPayment.find((p) => p._id === "cash")?.amount || 0) - (change[0]?.c || 0));
  const cashIn = round2(cashSales - expenses.cash);
  return {
    invoices: totals?.invoices || 0, sales: round2(totals?.sales || 0), taxable: round2(totals?.taxable || 0),
    tax: round2(totals?.tax || 0), cgst: round2(totals?.cgst || 0), sgst: round2(totals?.sgst || 0), igst: round2(totals?.igst || 0),
    qty: totals?.qty || 0, discount: round2(totals?.discount || 0), b2b: round2(totals?.b2b || 0),
    avgBill: totals?.invoices ? round2(totals.sales / totals.invoices) : 0,
    byPayment: byPayment.map((p) => ({ mode: p._id as string, amount: round2(p.amount) })),
    cashSales, cashInHand: cashIn, expenses, creditNoteRedeemed: round2(cnRedeemed),
    byLocation: byLocation.map((l) => ({ id: String(l._id), name: l.name, invoices: l.invoices, sales: round2(l.sales) })),
    byOperator: byOperator.map((o) => ({ id: String(o._id), name: o.name || "—", invoices: o.invoices, qty: o.qty, sales: round2(o.sales) })),
    bySalesperson: bySalesperson.map((s) => ({ id: s._id ? String(s._id) : "", name: s.name, invoices: s.invoices, qty: s.qty, sales: round2(s.sales) })),
    topItems: topItems.map((t) => ({ name: t._id, qty: t.qty, sales: round2(t.sales) })),
    cancelled, returns: { count: returns?.count || 0, amount: round2(returns?.amount || 0) }, purchases,
  };
}
export type Summary = Awaited<ReturnType<typeof buildSummary>>;

export async function lowStock(locations: string[] | null, limit = 50) {
  const products = await Product.find({ active: true, reorderLevel: { $gt: 0 } }).select("name articleNo reorderLevel variants._id").lean();
  if (!products.length) return [];
  const locs = await Location.find(locations ? { _id: { $in: locations } } : { active: true }).select("name").lean();
  const stock = await Stock.aggregate([
    { $match: { product: { $in: products.map((p) => p._id) }, location: { $in: locs.map((l) => l._id) } } },
    { $group: { _id: { p: "$product", l: "$location" }, qty: { $sum: "$qty" } } },
  ]);
  const map = new Map(stock.map((s) => [`${s._id.p}|${s._id.l}`, s.qty as number]));
  const out: { product: string; name: string; articleNo?: string; location: string; locationName: string; qty: number; reorderLevel: number }[] = [];
  for (const p of products) for (const l of locs) {
    const qty = map.get(`${p._id}|${l._id}`) ?? 0;
    if (qty <= (p.reorderLevel || 0)) out.push({ product: String(p._id), name: p.name, articleNo: p.articleNo ?? undefined, location: String(l._id), locationName: l.name, qty, reorderLevel: p.reorderLevel || 0 });
  }
  return out.sort((a, b) => a.qty - b.qty).slice(0, limit);
}

export function summaryEmailHtml(title: string, subtitle: string, s: Summary, low: Awaited<ReturnType<typeof lowStock>> = []) {
  const row = (cells: (string | number)[], head = false) =>
    `<tr>${cells.map((c, i) => `<${head ? "th" : "td"} style="padding:6px 10px;border-bottom:1px solid #eee;text-align:${i ? "right" : "left"};${head ? "background:#7a1426;color:#fff;font-weight:600" : ""}">${c}</${head ? "th" : "td"}>`).join("")}</tr>`;
  const table = (head: string[], rows: (string | number)[][]) =>
    rows.length ? `<table style="width:100%;border-collapse:collapse;font-size:13px;margin:6px 0 18px">${row(head, true)}${rows.map((r) => row(r)).join("")}</table>` : `<p style="color:#888;font-size:13px">No data</p>`;
  const kpi = (label: string, value: string) =>
    `<td style="padding:10px;background:#fbf6ee;border:1px solid #eadfcb;border-radius:8px"><div style="font-size:11px;color:#7a6a55;text-transform:uppercase;letter-spacing:.5px">${label}</div><div style="font-size:18px;font-weight:700;color:#5c0f1d">${value}</div></td>`;
  return `<!doctype html><html><body style="margin:0;background:#f4efe6;font-family:Segoe UI,Arial,sans-serif;color:#2b2118">
  <div style="max-width:720px;margin:0 auto;background:#fff">
    <div style="background:linear-gradient(135deg,#5c0f1d,#8e1b30);padding:22px 26px;color:#fff">
      <div style="font-family:Georgia,serif;font-size:26px;letter-spacing:1px">Averon</div>
      <div style="color:#e9cf8f;font-size:11px;letter-spacing:3px;text-transform:uppercase">Sarees &amp; Ethnic Wear</div>
      <div style="margin-top:14px;font-size:18px">${title}</div><div style="font-size:13px;opacity:.85">${subtitle}</div>
    </div>
    <div style="padding:22px 26px">
      <table style="width:100%;border-spacing:8px"><tr>${kpi("Net Sales", inr(s.sales))}${kpi("Invoices", String(s.invoices))}${kpi("Avg Bill", inr(s.avgBill))}</tr>
      <tr>${kpi("GST Collected", inr(s.tax))}${kpi("Discounts", inr(s.discount))}${kpi("Returns (CN)", `${s.returns.count} · ${inr(s.returns.amount)}`)}</tr></table>
      <h3 style="color:#5c0f1d;margin:18px 0 4px">Collections</h3>
      ${table(["Mode", "Amount"], [...s.byPayment.map((p) => [PAYMENT_LABEL[p.mode] || p.mode, inr(p.amount)]), ...(s.expenses.cash ? [["Less: cash expenses", `– ${inr(s.expenses.cash)}`]] : []), ["<b>Cash in hand</b>", `<b>${inr(s.cashInHand)}</b>`]])}
      ${s.expenses.count ? `<h3 style="color:#5c0f1d;margin:18px 0 4px">Expenses</h3>${table(["Type", "Amount"], [...s.expenses.byCategory.map((e) => [e.category, inr(e.amount)]), ["<b>Total</b>", `<b>${inr(s.expenses.amount)}</b>`]])}${s.expenses.pending ? `<p style="font-size:12px;color:#a15c00">Not yet cleared: ${inr(s.expenses.pending)}</p>` : ""}` : ""}
      ${s.byLocation.length > 1 ? `<h3 style="color:#5c0f1d;margin:18px 0 4px">Store-wise</h3>${table(["Store", "Invoices", "Sales"], s.byLocation.map((l) => [l.name, l.invoices, inr(l.sales)]))}` : ""}
      <h3 style="color:#5c0f1d;margin:18px 0 4px">Billing Operators</h3>
      ${table(["Operator", "Invoices", "Qty", "Sales"], s.byOperator.map((o) => [o.name, o.invoices, o.qty, inr(o.sales)]))}
      <h3 style="color:#5c0f1d;margin:18px 0 4px">Salesmen / Sales Girls</h3>
      ${table(["Name", "Invoices", "Qty", "Sales"], s.bySalesperson.map((o) => [o.name, o.invoices, o.qty, inr(o.sales)]))}
      <h3 style="color:#5c0f1d;margin:18px 0 4px">Top Items</h3>
      ${table(["Item", "Qty", "Sales"], s.topItems.map((t) => [t.name, t.qty, inr(t.sales)]))}
      ${s.purchases ? `<p style="font-size:13px">Purchases entered: <b>${s.purchases.count}</b> worth <b>${inr(s.purchases.amount)}</b></p>` : ""}
      ${s.cancelled ? `<p style="font-size:13px;color:#a11">Cancelled invoices: <b>${s.cancelled}</b></p>` : ""}
      ${low.length ? `<h3 style="color:#5c0f1d;margin:18px 0 4px">Low Stock Alerts</h3>${table(["Product", "Location", "Qty", "Reorder at"], low.slice(0, 20).map((l) => [l.name, l.locationName, l.qty, l.reorderLevel]))}` : ""}
      <p style="font-size:11px;color:#999;margin-top:24px">Generated automatically by Averon Billing on ${fmtDate(new Date(), true)}</p>
    </div>
  </div></body></html>`;
}
