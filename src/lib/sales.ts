import { Types } from "mongoose";
import { Customer, Location, Salesperson, CreditNote } from "@/models";
import { computeBill, applyOffers, matchGifts, type PromoInput, type ItemKind } from "./billing";
import { activeOffers } from "./offers";
import { stockMap } from "./catalog";
import { loadVariants, variantLabel, mapToObj } from "./catalog";
import { bad } from "./api";
import { getSettings } from "./settings";
import { findValidPromo, normalizeCustomer } from "./validators";
import { round2 } from "./format";
import { verifyToken } from "./session";
import type { AuthUser } from "./api";

export type SaleInput = {
  location: string;
  saleType: "b2c" | "b2b";
  customer?: { _id?: string; name?: string; phone?: string; email?: string; gstin?: string; businessName?: string; address?: string; stateCode?: string } | null;
  salesperson?: string | null;
  items: { variant: string; qty: number; salesperson?: string | null }[];
  promoCode?: string | null;
  payments: { mode: string; amount: number; reference?: string }[];
  creditNote?: { token: string; amount: number } | null;
  notes?: string;
};

/** Builds a fully priced & taxed sale from the database (never trusts client prices). */
export async function buildSale(d: SaleInput, user: AuthUser, opts: { keepPromo?: { code: string; type: string; value: number } | null; offersAt?: Date } = {}) {
  const settings = await getSettings();
  const loc = await Location.findById(d.location).lean();
  if (!loc || loc.type !== "store") throw bad("Billing is only possible at a store");
  if (!loc.active) throw bad("This store is inactive");
  if (!d.items?.length) throw bad("Add at least one item to the bill");

  // ---- customer
  let customer: Record<string, any> | null = null; // eslint-disable-line @typescript-eslint/no-explicit-any
  const c = d.customer;
  if (c?.phone) {
    const data = normalizeCustomer({ ...c });
    delete data._id; delete data.discountPct;
    const existing = await Customer.findOne({ phone: data.phone });
    if (existing) {
      for (const k of ["name", "email", "gstin", "businessName", "address", "stateCode"]) if (data[k]) existing.set(k, data[k]);
      if (data.gstin) existing.type = "b2b";
      await existing.save();
      customer = existing.toObject();
    } else {
      if (!data.name) throw bad("Customer name is required");
      customer = (await Customer.create(data)).toObject();
    }
  }
  if (d.saleType === "b2b") {
    if (!customer?.gstin) throw bad("B2B invoice requires a customer with a valid GSTIN");
  }
  const custState = customer?.gstin ? String(customer.gstin).slice(0, 2) : customer?.stateCode;
  const interState = d.saleType === "b2b" && !!custState && custState !== loc.stateCode;
  const placeOfSupply = interState ? custState : loc.stateCode;

  // ---- salespeople
  const spIds = [d.salesperson, ...d.items.map((i) => i.salesperson)].filter(Boolean) as string[];
  const sps = await Salesperson.find({ _id: { $in: spIds } }).lean();
  const spName = new Map(sps.map((s) => [String(s._id), s.name]));

  // ---- items
  const info = await loadVariants(d.items.map((i) => i.variant));
  const lines = d.items.map((it) => {
    const i = info.get(String(it.variant));
    if (!i) throw bad("An item in the bill no longer exists");
    if (!i.product.active || i.variant.active === false) throw bad(`${i.product.name} is inactive and cannot be billed`);
    const qty = Number(it.qty);
    if (!(qty > 0) || !Number.isInteger(qty)) throw bad(`Invalid quantity for ${i.product.name}`);
    const v = i.variant;
    const unitPrice = d.saleType === "b2b" ? (v.wholesalePrice || v.retailPrice || v.mrp) : (v.retailPrice || v.mrp);
    if (!(unitPrice > 0)) throw bad(`${i.product.name} has no selling price. Update the product first.`);
    const sp = it.salesperson || d.salesperson || null;
    return {
      product: i.product._id, variant: v._id, barcode: v.barcode, name: variantLabel(i.product, v), attrs: mapToObj(v.attrs), hsn: i.hsn,
      qty, mrp: v.mrp, unitPrice, discountPct: v.discountPct || 0, taxInclusive: i.product.taxInclusive !== false, slabs: i.slabs,
      salesperson: sp ? new Types.ObjectId(sp) : undefined, salespersonName: sp ? spName.get(String(sp)) : undefined,
      kind: (i.product.kind || "regular") as ItemKind, brand: i.product.brand ?? undefined,
      category: i.product.category ? String(i.product.category) : undefined, subcategory: i.product.subcategory ? String(i.product.subcategory) : undefined,
    };
  });
  if (!lines.some((l) => l.kind !== "gift")) throw bad("Gift items cannot be billed on their own");

  // ---- approved offers: discount schemes (item / brand / category / customer) and gift offers
  const offers = await activeOffers(d.location, opts.offersAt);
  const offered = applyOffers(lines.map((l) => ({ ...l, product: String(l.product), variant: String(l.variant) })), {
    discounts: offers.discounts, gifts: offers.gifts, customer: customer?._id ? String(customer._id) : null,
  });
  const giftLines = offered.lines.filter((l) => l.kind === "gift");
  const gm = matchGifts(offered.gifts, giftLines.map((l) => ({ variant: l.variant, qty: l.qty })));
  if (gm.extra.length) {
    const names = gm.extra.map((x) => lines.find((l) => String(l.variant) === x.variant)?.name).join(", ");
    throw bad(`${names}: gift items can be given only when the bill meets a gift offer's conditions`);
  }
  const giftNotes: { offer: string; name: string; note: string }[] = [];
  if (gm.missing.length) {
    const stock = await stockMap(d.location, gm.missing.flatMap((m) => m.rewards).map((x) => new Types.ObjectId(x)));
    for (const m of gm.missing) {
      if (m.rewards.some((r) => (stock.get(r) || 0) > 0)) throw bad(`This bill qualifies for the gift offer “${m.name}”. The gift item must be added to the bill (${m.qty} pc).`);
      giftNotes.push({ offer: m.offer, name: m.name, note: `Gift out of stock (${m.qty} pc not given)` });
    }
  }
  const giftOf = new Map(gm.given.map((g) => [g.variant, g.name]));
  const priced = offered.lines.map((l) => ({ ...l, product: new Types.ObjectId(l.product), variant: new Types.ObjectId(l.variant), giftOffer: l.kind === "gift" ? giftOf.get(l.variant) : undefined }));

  // ---- promo
  let promo: PromoInput = null;
  let promoDoc: { _id?: unknown; code: string; type: string; value: number } | null = null;
  if (opts.keepPromo !== undefined) {
    promoDoc = opts.keepPromo;
    if (promoDoc?.code) {
      const full = await (await import("@/models")).Promo.findOne({ code: promoDoc.code }).lean();
      promo = { code: promoDoc.code, type: promoDoc.type as "percent" | "flat", value: promoDoc.value, minAmount: full?.minAmount ?? undefined, maxDiscount: full?.maxDiscount ?? undefined };
    }
  } else if (d.promoCode?.trim()) {
    const p = await findValidPromo(d.promoCode, d.location);
    promoDoc = p as never;
    promo = { code: p.code, type: p.type as "percent" | "flat", value: p.value, minAmount: p.minAmount ?? undefined, maxDiscount: p.maxDiscount ?? undefined };
  }

  const bill = computeBill({
    lines: priced, interState, customerDiscountPct: customer?.discountPct || 0, promo,
    discountMode: (settings.discountMode as "both" | "either") || "both",
  });
  if (promo && !bill.totals.promoApplied && bill.totals.promoMessage && !bill.totals.customerDiscountApplied) throw bad(bill.totals.promoMessage);

  // ---- payments
  const grand = bill.totals.grandTotal;
  let cnApply: { id: string; nonce: string; amount: number; number: string; via?: string; by?: string } | null = null;
  if (d.creditNote?.token) {
    const t = await verifyToken<{ cn: string; nonce: string; via?: string; by?: string }>(d.creditNote.token);
    if (!t) throw bad("Credit note verification expired. Please verify the OTP again.");
    const cn = await CreditNote.findById(t.cn).lean();
    if (!cn || cn.status !== "active") throw bad("Credit note is not active");
    const amount = round2(Math.min(Number(d.creditNote.amount) || 0, cn.balance, grand));
    if (amount > 0) cnApply = { id: t.cn, nonce: t.nonce, amount, number: cn.number, via: t.via, by: t.by };
  }
  const payments = (d.payments || []).filter((p) => Number(p.amount) > 0 && p.mode !== "credit_note").map((p) => ({ mode: p.mode, amount: round2(Number(p.amount)), reference: p.reference }));
  if (cnApply) payments.unshift({ mode: "credit_note", amount: cnApply.amount, reference: cnApply.number });
  const paid = round2(payments.reduce((s, p) => s + p.amount, 0));
  if (paid + 0.001 < grand) throw bad(`Payment short by ₹${round2(grand - paid)}. Collect the full amount to complete the bill.`);
  let change = round2(paid - grand);
  if (change > 0) {
    const cash = payments.filter((p) => p.mode === "cash").reduce((s, p) => s + p.amount, 0);
    if (cash < change) throw bad("Only cash payments can be more than the bill amount (to return change)");
  } else change = 0;

  return {
    loc, customer, interState, placeOfSupply, promoDoc, cnApply, payments, change,
    lines: bill.lines.map(({ slabs, brand, category, subcategory, noBillDiscount, ...l }) => l), // eslint-disable-line @typescript-eslint/no-unused-vars
    totals: bill.totals,
    offers: [
      ...Object.values(bill.lines.filter((l) => l.discountRule && l.lineDiscount > 0).reduce((m: Record<string, { kind: string; ref: string; name: string; amount: number }>, l) => {
        const k = String(l.discountRule);
        m[k] = m[k] || { kind: "discount", ref: k, name: l.discountLabel || "Discount", amount: 0 };
        m[k].amount = round2(m[k].amount + l.lineDiscount);
        return m;
      }, {})),
      ...gm.given.map((g) => ({ kind: "gift", ref: g.offer, name: g.name, qty: g.qty, item: lines.find((l) => String(l.variant) === g.variant)?.name })),
      ...giftNotes.map((g) => ({ kind: "gift", ref: g.offer, name: g.name, qty: 0, note: g.note })),
    ],
    salesperson: d.salesperson ? new Types.ObjectId(d.salesperson) : undefined,
    salespersonName: d.salesperson ? spName.get(String(d.salesperson)) : undefined,
  };
}

/** Atomically consume credit note balance; prevents duplicate use. */
export async function redeemCreditNote(cn: { id: string; nonce: string; amount: number; via?: string; by?: string }, sale: { _id: Types.ObjectId; number: string }) {
  const now = new Date();
  const res = await CreditNote.findOneAndUpdate(
    { _id: cn.id, status: "active", redeemNonce: cn.nonce, balance: { $gte: cn.amount - 0.001 }, $or: [{ validTill: null }, { validTill: { $gte: now } }] },
    { $inc: { balance: -cn.amount }, $unset: { redeemNonce: 1 }, $push: { redemptions: { sale: sale._id, saleNumber: sale.number, amount: cn.amount, at: now, via: cn.via || "otp", approvedBy: cn.by || undefined } } },
    { new: true },
  );
  if (!res) throw bad("Credit note could not be applied (already used, expired or OTP not verified). Verify again.");
  if (res.balance <= 0.009) { res.balance = 0; res.status = "redeemed"; await res.save(); }
}

export async function restoreCreditNote(cnId: string, saleId: Types.ObjectId, amount: number) {
  await CreditNote.updateOne({ _id: cnId }, { $inc: { balance: amount }, $set: { status: "active" }, $pull: { redemptions: { sale: saleId } } });
}
