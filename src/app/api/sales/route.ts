import { Types } from "mongoose";
import { route, body, assertLocation, locationFilter, escapeRegex, bad } from "@/lib/api";
import { Sale, Promo } from "@/models";
import { buildSale, redeemCreditNote, type SaleInput } from "@/lib/sales";
import { nextDocNumber } from "@/lib/counters";
import { applyStock } from "@/lib/stock";
import { dayRange } from "@/lib/format";

export const GET = route(async ({ req, user }) => {
  const sp = req.nextUrl.searchParams;
  const locs = await locationFilter(user, sp.get("location"));
  const f: Record<string, unknown> = {};
  if (locs) f.location = { $in: locs.map((l) => new Types.ObjectId(l)) };
  if (sp.get("from")) { const r = dayRange(sp.get("from")!, sp.get("to") || undefined); f.createdAt = { $gte: r.start, $lte: r.end }; }
  if (sp.get("status")) f.status = sp.get("status");
  if (sp.get("type")) f.saleType = sp.get("type");
  if (sp.get("operator")) f.createdBy = sp.get("operator");
  if (sp.get("mine")) f.createdBy = user.id;
  const q = sp.get("q")?.trim();
  if (q) { const r = new RegExp(escapeRegex(q), "i"); f.$or = [{ number: r }, { "customerSnapshot.phone": r }, { "customerSnapshot.name": r }, { "items.barcode": q }]; }
  const page = Math.max(1, Number(sp.get("page")) || 1), limit = Math.min(200, Number(sp.get("limit")) || 50);
  const [sales, total] = await Promise.all([
    Sale.find(f).select("number createdAt saleType customerSnapshot totals.grandTotal totals.qty status location createdByName payments salespersonName whatsappSentAt")
      .populate("location", "name code").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Sale.countDocuments(f),
  ]);
  return { sales, total, page, limit };
}, { perm: "sales.view" });

export const POST = route(async ({ req, user }) => {
  const d = await body<SaleInput>(req);
  assertLocation(user, d.location);
  if (String(d.customer?.phone || "").replace(/\D/g, "").length < 10) throw bad("Customer mobile number is required for every bill");
  const b = await buildSale(d, user);
  const _id = new Types.ObjectId();
  const number = await nextDocNumber("INV", b.loc.invoicePrefix || b.loc.code);
  await applyStock(b.lines.map((l) => ({ location: d.location, product: l.product, variant: l.variant, change: -l.qty, kind: "sale", name: l.name,
    refType: "Sale", ref: _id, refNo: number, user: user.id })));
  if (b.cnApply) {
    try { await redeemCreditNote(b.cnApply, { _id, number }); }
    catch (e) {
      await applyStock(b.lines.map((l) => ({ location: d.location, product: l.product, variant: l.variant, change: l.qty, kind: "sale_cancel",
        refType: "Sale", ref: _id, refNo: number, note: "Rollback", user: user.id })), { allowNegative: true });
      throw e;
    }
  }
  if (b.promoDoc && b.totals.promoApplied) await Promo.updateOne({ code: b.promoDoc.code }, { $inc: { usedCount: 1 } });
  const c = b.customer;
  const sale = await Sale.create({
    _id, number, location: d.location, saleType: d.saleType, customer: c?._id,
    customerSnapshot: c ? { name: c.name, phone: c.phone, email: c.email, gstin: c.gstin, businessName: c.businessName, address: c.address, stateCode: c.stateCode } : { name: "Walk-in Customer" },
    placeOfSupply: b.placeOfSupply, interState: b.interState, items: b.lines,
    salesperson: b.salesperson, salespersonName: b.salespersonName, customerDiscountPct: c?.discountPct || 0,
    promo: b.totals.promoApplied && b.promoDoc ? { code: b.promoDoc.code, type: b.promoDoc.type, value: b.promoDoc.value } : undefined,
    totals: b.totals, payments: b.payments, changeReturned: b.change,
    creditNoteApplied: b.cnApply ? { creditNote: b.cnApply.id, number: b.cnApply.number, amount: b.cnApply.amount } : undefined,
    offers: b.offers, notes: d.notes, createdBy: user.id, createdByName: user.name,
    history: [{ at: new Date(), user: user.id, userName: user.name, action: "created" }],
  });
  return { sale: { _id: sale._id, number: sale.number, grandTotal: b.totals.grandTotal, change: b.change } };
}, { perm: "pos" });
