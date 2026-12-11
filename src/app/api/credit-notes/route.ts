import { Types } from "mongoose";
import { route, body, bad, notFound, assertLocation, locationFilter, escapeRegex } from "@/lib/api";
import { Sale, CreditNote, Customer } from "@/models";
import { nextDocNumber } from "@/lib/counters";
import { applyStock } from "@/lib/stock";
import { getSettings } from "@/lib/settings";
import { round2, dayRange } from "@/lib/format";

export const GET = route(async ({ req, user }) => {
  const sp = req.nextUrl.searchParams;
  const locs = await locationFilter(user, sp.get("location"));
  const f: Record<string, unknown> = {};
  if (locs) f.location = { $in: locs.map((l) => new Types.ObjectId(l)) };
  if (sp.get("status")) f.status = sp.get("status");
  if (sp.get("from")) { const r = dayRange(sp.get("from")!, sp.get("to") || undefined); f.createdAt = { $gte: r.start, $lte: r.end }; }
  const q = sp.get("q")?.trim();
  if (q) { const r = new RegExp(escapeRegex(q), "i"); f.$or = [{ number: r }, { saleNumber: r }, { "customerSnapshot.phone": r }, { "customerSnapshot.name": r }]; }
  // expire old notes lazily
  await CreditNote.updateMany({ status: "active", validTill: { $lt: new Date() } }, { $set: { status: "expired" } });
  return { creditNotes: await CreditNote.find(f).populate("location", "name").sort({ createdAt: -1 }).limit(300).lean() };
}, { perm: ["returns", "sales.view"] });

/** Sales return → stock back in, credit note issued (no cash refund). */
export const POST = route(async ({ req, user }) => {
  const d = await body<{ sale: string; items: { itemId: string; qty: number }[]; reason?: string; phone?: string; name?: string }>(req);
  const sale = await Sale.findById(d.sale);
  if (!sale) throw notFound("Invoice not found");
  assertLocation(user, String(sale.location));
  if (sale.status !== "completed") throw bad("Returns are not possible on a cancelled invoice");
  const reqItems = (d.items || []).filter((i) => Number(i.qty) > 0);
  if (!reqItems.length) throw bad("Select the items being returned");

  let phone = sale.customerSnapshot?.phone || "";
  let customerId = sale.customer;
  if (!phone) {
    phone = String(d.phone || "").replace(/\D/g, "").slice(-10);
    if (phone.length !== 10) throw bad("Customer mobile number is required to issue a credit note (used for OTP verification)");
    const cust = await Customer.findOneAndUpdate({ phone }, { $setOnInsert: { phone, name: d.name || "Customer" } }, { upsert: true, new: true });
    customerId = cust._id;
  }

  // reserve quantities atomically (prevents double returns)
  const reserved: { itemId: string; qty: number }[] = [];
  const cnItems = [];
  try {
    for (const r of reqItems) {
      const it = sale.items.id(r.itemId);
      if (!it) throw bad("Invalid item");
      const qty = Number(r.qty);
      if (!Number.isInteger(qty)) throw bad("Invalid return quantity");
      const res = await Sale.updateOne(
        { _id: sale._id, items: { $elemMatch: { _id: it._id, returnedQty: { $lte: (it.qty || 0) - qty } } } },
        { $inc: { "items.$.returnedQty": qty } },
      );
      if (!res.modifiedCount) throw bad(`Return quantity for ${it.name} is more than what is left to return`);
      reserved.push({ itemId: r.itemId, qty });
      const f = qty / (it.qty || 1);
      cnItems.push({ saleItem: it._id, product: it.product, variant: it.variant, barcode: it.barcode, name: it.name, hsn: it.hsn, qty,
        taxable: round2((it.taxable || 0) * f), gstRate: it.gstRate, cgst: round2((it.cgst || 0) * f), sgst: round2((it.sgst || 0) * f),
        igst: round2((it.igst || 0) * f), total: round2((it.total || 0) * f) });
    }
  } catch (e) {
    for (const r of reserved) await Sale.updateOne({ _id: sale._id, "items._id": r.itemId }, { $inc: { "items.$.returnedQty": -r.qty } });
    throw e;
  }
  const s = await getSettings();
  const _id = new Types.ObjectId();
  const loc = await (await import("@/models")).Location.findById(sale.location).lean();
  const number = await nextDocNumber("CN", loc?.invoicePrefix || loc?.code);
  await applyStock(cnItems.map((i) => ({ location: sale.location, product: i.product!, variant: i.variant!, change: i.qty, kind: "return", refType: "CreditNote", ref: _id, refNo: number, user: user.id })));
  const amount = round2(cnItems.reduce((a, i) => a + i.total, 0));
  const cn = await CreditNote.create({
    _id, number, location: sale.location, sale: sale._id, saleNumber: sale.number, customer: customerId,
    customerSnapshot: { name: sale.customerSnapshot?.name || d.name, phone, gstin: sale.customerSnapshot?.gstin },
    interState: sale.interState, items: cnItems,
    taxable: round2(cnItems.reduce((a, i) => a + i.taxable, 0)), cgst: round2(cnItems.reduce((a, i) => a + i.cgst, 0)),
    sgst: round2(cnItems.reduce((a, i) => a + i.sgst, 0)), igst: round2(cnItems.reduce((a, i) => a + i.igst, 0)),
    amount, balance: amount, reason: d.reason,
    validTill: s.creditNoteValidityDays ? new Date(Date.now() + s.creditNoteValidityDays * 86400000) : null,
    createdBy: user.id,
  });
  await Sale.updateOne({ _id: sale._id }, { $push: { history: { at: new Date(), user: user.id, userName: user.name, action: "returned", note: `Credit note ${number} for ₹${amount}` } } });
  return { creditNote: { _id: cn._id, number: cn.number, amount } };
}, { perm: "returns" });
