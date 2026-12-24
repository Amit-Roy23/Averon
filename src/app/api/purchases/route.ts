import { Types } from "mongoose";
import { route, body, bad, assertLocation, locationFilter, escapeRegex } from "@/lib/api";
import { Purchase, Location, Supplier } from "@/models";
import { buildPurchaseItems, updatePricing, type PurchaseLineIn } from "@/lib/validators";
import { nextDocNumber } from "@/lib/counters";
import { applyStock } from "@/lib/stock";
import { dayRange, round2 } from "@/lib/format";

export const GET = route(async ({ req, user }) => {
  const sp = req.nextUrl.searchParams;
  const locs = await locationFilter(user, sp.get("location"));
  const f: Record<string, unknown> = {};
  if (locs) f.location = { $in: locs.map((l) => new Types.ObjectId(l)) };
  if (sp.get("supplier")) f.supplier = sp.get("supplier");
  if (sp.get("status")) f.paymentStatus = sp.get("status") === "due" ? { $in: ["unpaid", "partial"] } : sp.get("status");
  if (sp.get("from")) { const r = dayRange(sp.get("from")!, sp.get("to") || undefined); f.invoiceDate = { $gte: r.start, $lte: r.end }; }
  if (sp.get("q")) { const r = new RegExp(escapeRegex(sp.get("q")!), "i"); f.$or = [{ number: r }, { supplierInvoiceNo: r }]; }
  const purchases = await Purchase.find(f).select("-items").populate("supplier", "name").populate("location", "name").sort({ createdAt: -1 }).limit(Math.min(500, Number(sp.get("limit")) || 500)).lean();
  const due = purchases.reduce((s, p) => s + Math.max(0, (p.total || 0) - (p.paidAmount || 0)), 0);
  return { purchases, totals: { count: purchases.length, amount: round2(purchases.reduce((s, p) => s + (p.total || 0), 0)), due: round2(due) } };
}, { perm: "purchases.view" });

export const POST = route(async ({ req, user }) => {
  const d = await body<{ location: string; supplier: string; supplierInvoiceNo?: string; invoiceDate?: string; dueDate?: string; items: PurchaseLineIn[];
    otherCharges?: number; paidAmount?: number; paymentMode?: string; paymentRef?: string; attachment?: unknown; notes?: string }>(req);
  assertLocation(user, d.location);
  const loc = await Location.findById(d.location).lean();
  if (!loc) throw bad("Select a store or godown");
  if (!d.supplier || !(await Supplier.exists({ _id: d.supplier }))) throw bad("Select a supplier");
  const items = await buildPurchaseItems(d.items);
  const taxable = round2(items.reduce((s, i) => s + i.taxable, 0)), tax = round2(items.reduce((s, i) => s + i.tax, 0));
  const other = round2(Number(d.otherCharges) || 0);
  const total = round2(taxable + tax + other);
  const paid = Math.min(total, round2(Number(d.paidAmount) || 0));
  const _id = new Types.ObjectId();
  const number = await nextDocNumber("PUR");
  await applyStock(items.map((i) => ({ location: d.location, product: i.product, variant: i.variant, change: i.qty, kind: "purchase", refType: "Purchase", ref: _id, refNo: number, user: user.id })));
  await updatePricing(items, { allowDiscount: user.role === "admin" });
  const p = await Purchase.create({
    _id, number, location: d.location, supplier: d.supplier, supplierInvoiceNo: d.supplierInvoiceNo, invoiceDate: d.invoiceDate ? new Date(d.invoiceDate) : new Date(),
    dueDate: d.dueDate || undefined, items: items.map(({ _pricing, ...i }) => i), taxable, tax, otherCharges: other, total, // eslint-disable-line @typescript-eslint/no-unused-vars
    paidAmount: paid, paymentStatus: paid >= total ? "paid" : paid > 0 ? "partial" : "unpaid",
    payments: paid > 0 ? [{ date: new Date(), amount: paid, mode: d.paymentMode || "bank", reference: d.paymentRef, user: user.id }] : [],
    attachment: d.attachment || undefined, notes: d.notes, createdBy: user.id,
  });
  return { purchase: { _id: p._id, number: p.number } };
}, { perm: "purchases.manage" });
