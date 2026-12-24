/**
 * Pure billing & GST engine shared by the POS (client) and the API (server).
 * The server always recomputes the bill from database prices – the client copy
 * is only used for the live preview.
 */
import { round2 } from "./format";

export type TaxSlab = { upTo: number | null; rate: number };

export type CartLineInput = {
  qty: number;
  unitPrice: number;          // price chosen for the sale type (retail / wholesale)
  discountPct?: number;       // product level discount %
  discountFlat?: number;      // ₹ off per unit (flat discount scheme)
  freeQty?: number;           // units given free (buy N get M free)
  noBillDiscount?: boolean;   // gift items & shopping bags: no bill-level discount
  taxInclusive: boolean;      // true = price includes GST (backward calc), false = GST added on top (forward calc)
  slabs: TaxSlab[];           // GST slabs (per-unit taxable value thresholds)
};

export type PromoInput = { code: string; type: "percent" | "flat"; value: number; minAmount?: number; maxDiscount?: number } | null;

export type BillInput<L extends CartLineInput> = {
  lines: L[];
  interState: boolean;
  customerDiscountPct?: number;
  promo?: PromoInput;
  discountMode?: "both" | "either";
};

export type ComputedLine = {
  gross: number; lineDiscount: number; billDiscount: number; net: number;
  taxable: number; gstRate: number; cgst: number; sgst: number; igst: number; tax: number; total: number;
};

export type BillTotals = {
  gross: number; itemDiscount: number; customerDiscount: number; promoDiscount: number;
  taxable: number; cgst: number; sgst: number; igst: number; tax: number;
  total: number; roundOff: number; grandTotal: number; qty: number;
  promoApplied: boolean; customerDiscountApplied: boolean; promoMessage?: string;
};

export function sortSlabs(slabs: TaxSlab[]) {
  return [...(slabs?.length ? slabs : [{ upTo: null, rate: 0 }])].sort((a, b) =>
    a.upTo === null ? 1 : b.upTo === null ? -1 : a.upTo - b.upTo);
}

/** Choose GST rate and split a net amount into taxable + tax. */
export function taxFor(net: number, qty: number, slabs: TaxSlab[], inclusive: boolean) {
  const sorted = sortSlabs(slabs);
  const unit = qty > 0 ? net / qty : 0;
  for (const s of sorted) {
    const taxableUnit = inclusive ? unit / (1 + s.rate / 100) : unit;
    if (s.upTo === null || taxableUnit <= s.upTo + 1e-9) {
      const taxable = inclusive ? net / (1 + s.rate / 100) : net;
      const tax = inclusive ? net - taxable : taxable * (s.rate / 100);
      return { rate: s.rate, taxable: round2(taxable), tax: round2(tax) };
    }
  }
  const last = sorted[sorted.length - 1];
  const taxable = inclusive ? net / (1 + last.rate / 100) : net;
  return { rate: last.rate, taxable: round2(taxable), tax: round2(inclusive ? net - taxable : taxable * last.rate / 100) };
}

export function promoDiscountFor(promo: PromoInput | undefined, base: number): { amount: number; message?: string } {
  if (!promo) return { amount: 0 };
  if (promo.minAmount && base < promo.minAmount) return { amount: 0, message: `Minimum bill ₹${promo.minAmount} required for ${promo.code}` };
  let amt = promo.type === "percent" ? (base * promo.value) / 100 : promo.value;
  if (promo.maxDiscount && promo.maxDiscount > 0) amt = Math.min(amt, promo.maxDiscount);
  return { amount: round2(Math.min(amt, base)) };
}

export function computeBill<L extends CartLineInput>(input: BillInput<L>): { lines: (L & ComputedLine)[]; totals: BillTotals } {
  const lines = input.lines.filter((l) => l.qty > 0);
  const pre = lines.map((l) => {
    const gross = round2(l.unitPrice * l.qty);
    const raw = (gross * Math.min(100, Math.max(0, l.discountPct || 0))) / 100 + Math.max(0, l.discountFlat || 0) * l.qty + Math.max(0, Math.min(l.qty, l.freeQty || 0)) * l.unitPrice;
    const lineDiscount = round2(Math.min(gross, raw));
    return { gross, lineDiscount, after: round2(gross - lineDiscount), share: !l.noBillDiscount };
  });
  // bill-level discounts never apply to gift items / shopping bags
  const base = round2(pre.reduce((s, p) => s + (p.share ? p.after : 0), 0));

  // Bill level discounts: customer-specific % and/or promo code
  const custPct = Math.min(100, Math.max(0, input.customerDiscountPct || 0));
  const mode = input.discountMode || "both";
  let customerDiscount = 0, promoDiscount = 0, promoMessage: string | undefined;
  const custAmt = round2((base * custPct) / 100);
  if (mode === "both") {
    customerDiscount = custAmt;
    const p = promoDiscountFor(input.promo, round2(base - customerDiscount));
    promoDiscount = p.amount; promoMessage = p.message;
  } else {
    const p = promoDiscountFor(input.promo, base);
    promoMessage = p.message;
    if (p.amount > custAmt) { promoDiscount = p.amount; if (custAmt > 0) promoMessage = "Promo code applied instead of customer discount (better value)"; }
    else { customerDiscount = custAmt; if (p.amount > 0) promoMessage = "Customer discount applied instead of promo (better value)"; }
  }
  const billDiscount = round2(Math.min(base, customerDiscount + promoDiscount));

  // Allocate bill discount proportionally; last line absorbs rounding
  let allocated = 0;
  const lastShared = pre.map((p) => p.share).lastIndexOf(true);
  const out = lines.map((l, i) => {
    const p = pre[i];
    let share = 0;
    if (billDiscount > 0 && base > 0 && p.share) {
      share = i === lastShared ? round2(billDiscount - allocated) : round2((billDiscount * p.after) / base);
      allocated = round2(allocated + share);
    }
    const net = round2(Math.max(0, p.after - share));
    const t = taxFor(net, l.qty, l.slabs, l.taxInclusive);
    const cgst = input.interState ? 0 : round2(t.tax / 2);
    const sgst = input.interState ? 0 : round2(t.tax - cgst);
    const igst = input.interState ? t.tax : 0;
    const total = l.taxInclusive ? net : round2(t.taxable + t.tax);
    return { ...l, gross: p.gross, lineDiscount: p.lineDiscount, billDiscount: share, net, taxable: t.taxable, gstRate: t.rate, cgst, sgst, igst, tax: t.tax, total };
  });

  const sum = (k: keyof ComputedLine) => round2(out.reduce((s, l) => s + (l[k] as number), 0));
  const total = sum("total");
  const grandTotal = Math.round(total);
  return {
    lines: out,
    totals: {
      gross: sum("gross"), itemDiscount: sum("lineDiscount"), customerDiscount, promoDiscount,
      taxable: sum("taxable"), cgst: sum("cgst"), sgst: sum("sgst"), igst: sum("igst"), tax: sum("tax"),
      total, roundOff: round2(grandTotal - total), grandTotal,
      qty: out.reduce((s, l) => s + l.qty, 0),
      promoApplied: promoDiscount > 0, customerDiscountApplied: customerDiscount > 0, promoMessage,
    },
  };
}

/** GST rate summary rows for printing on invoices */
export function taxSummary(lines: { hsn?: string; gstRate: number; taxable: number; cgst: number; sgst: number; igst: number }[]) {
  const map = new Map<string, { hsn: string; rate: number; taxable: number; cgst: number; sgst: number; igst: number }>();
  for (const l of lines) {
    const key = `${l.hsn || "-"}|${l.gstRate}`;
    const r = map.get(key) || { hsn: l.hsn || "-", rate: l.gstRate, taxable: 0, cgst: 0, sgst: 0, igst: 0 };
    r.taxable = round2(r.taxable + l.taxable); r.cgst = round2(r.cgst + l.cgst); r.sgst = round2(r.sgst + l.sgst); r.igst = round2(r.igst + l.igst);
    map.set(key, r);
  }
  return [...map.values()];
}

/* =====================================================================
 * Offers: discount schemes (item / brand / category / customer, time-bound)
 * and gift offers (bill-value slabs). Pure – shared by POS preview and server.
 * ===================================================================== */
export type ItemKind = "regular" | "gift" | "bag";
export type OfferLineMeta = { product: string; variant: string; brand?: string; category?: string; subcategory?: string; kind?: ItemKind };
export type OfferScope = { scope: "all" | "products" | "brands" | "categories"; products?: string[]; brands?: string[]; categories?: string[] };
export type DiscountRule = OfferScope & { _id: string; name: string; type: "percent" | "flat" | "buy_get"; value: number; buyQty?: number; getQty?: number; customers?: string[] };
export type GiftRule = OfferScope & { _id: string; name: string; slabs: { minValue: number; qty: number; rewards: string[] }[] };
export type EarnedGift = { offer: string; name: string; minValue: number; value: number; qty: number; rewards: string[] };
export type OfferHint = { offer: string; name: string; value: number; nextMin: number; need: number };
export type OfferedLine<L> = L & { discountPct: number; discountFlat: number; freeQty: number; noBillDiscount: boolean; discountLabel?: string; discountRule?: string };

export function inScope(l: OfferLineMeta, s: OfferScope) {
  if ((l.kind || "regular") !== "regular") return false;
  switch (s.scope) {
    case "products": return (s.products || []).map(String).includes(String(l.product));
    case "brands": return !!l.brand && (s.brands || []).some((b) => b.trim().toLowerCase() === l.brand!.trim().toLowerCase());
    case "categories": return (s.categories || []).map(String).some((c) => c === String(l.category) || c === String(l.subcategory));
    default: return true;
  }
}
const forCustomer = (r: DiscountRule, customer?: string | null) => !r.customers?.length || (!!customer && r.customers.map(String).includes(String(customer)));

/**
 * 1. Each regular line gets the single best discount: its own item discount % or the best approved scheme
 *    (percent / flat ₹ per unit) that matches item, brand, category and customer.
 * 2. "Buy N get M free" schemes: among in-scope, otherwise undiscounted units, the cheapest M of every N+M are free.
 * 3. Gift offers: value of in-scope, undiscounted items (discounted / free units excluded) → highest slab reached.
 */
export function applyOffers<L extends CartLineInput & OfferLineMeta>(lines: L[], o: { discounts?: DiscountRule[]; gifts?: GiftRule[]; customer?: string | null }) {
  const discounts = o.discounts || [];
  const out: OfferedLine<L>[] = lines.map((l) => {
    if ((l.kind || "regular") !== "regular") return { ...l, discountPct: 0, discountFlat: 0, freeQty: 0, noBillDiscount: true, discountLabel: undefined, discountRule: undefined };
    let pct = Math.max(0, l.discountPct || 0), flat = 0, label: string | undefined = pct ? "Item discount" : undefined, rule: string | undefined;
    let best = (l.unitPrice * pct) / 100;
    for (const r of discounts) {
      if (r.type === "buy_get" || !inScope(l, r) || !forCustomer(r, o.customer)) continue;
      const amt = r.type === "percent" ? (l.unitPrice * Math.min(100, r.value)) / 100 : Math.min(r.value, l.unitPrice);
      if (amt > best + 1e-9) { best = amt; label = r.name; rule = r._id; pct = r.type === "percent" ? Math.min(100, r.value) : 0; flat = r.type === "flat" ? round2(Math.min(r.value, l.unitPrice)) : 0; }
    }
    return { ...l, discountPct: pct, discountFlat: flat, freeQty: 0, noBillDiscount: false, discountLabel: label, discountRule: rule };
  });
  const undiscounted = (l: OfferedLine<L>) => (l.kind || "regular") === "regular" && !l.discountPct && !l.discountFlat && !l.freeQty;
  for (const r of discounts) {
    if (r.type !== "buy_get" || !forCustomer(r, o.customer)) continue;
    const n = Math.max(1, Math.floor(r.buyQty || 0)), m = Math.max(1, Math.floor(r.getQty || 1));
    const units: { i: number; price: number }[] = [];
    out.forEach((l, i) => { if (undiscounted(l) && inScope(l, r)) for (let k = 0; k < l.qty; k++) units.push({ i, price: l.unitPrice }); });
    units.sort((a, b) => b.price - a.price || a.i - b.i);
    const groups = Math.floor(units.length / (n + m));
    if (!groups) continue;
    const touched = new Set<number>();
    for (let g = 0; g < groups; g++) {
      const grp = units.slice(g * (n + m), (g + 1) * (n + m));
      grp.forEach((u) => touched.add(u.i));
      for (const u of grp.slice(n)) out[u.i].freeQty += 1;
    }
    for (const i of touched) if (out[i].freeQty) { out[i].discountLabel = r.name; out[i].discountRule = r._id; }
  }
  const earned: EarnedGift[] = [], hints: OfferHint[] = [];
  for (const g of o.gifts || []) {
    const value = round2(out.reduce((s, l) => s + (undiscountedOrFree(l) && inScope(l, g) ? (l.qty - l.freeQty) * l.unitPrice : 0), 0));
    const slabs = [...(g.slabs || [])].filter((x) => x.minValue > 0 && x.qty > 0 && x.rewards?.length).sort((a, b) => a.minValue - b.minValue);
    const got = slabs.filter((x) => value + 1e-9 >= x.minValue).at(-1);
    if (got) earned.push({ offer: g._id, name: g.name, minValue: got.minValue, value, qty: got.qty, rewards: got.rewards.map(String) });
    const next = slabs.find((x) => x.minValue > value + 1e-9);
    if (next && value > 0) hints.push({ offer: g._id, name: g.name, value, nextMin: next.minValue, need: round2(next.minValue - value) });
  }
  return { lines: out, gifts: earned, hints };
}
// units given free under "buy N get M" are excluded, the rest of an undiscounted line counts
function undiscountedOrFree(l: { kind?: ItemKind; discountPct: number; discountFlat: number }) {
  return (l.kind || "regular") === "regular" && !l.discountPct && !l.discountFlat;
}

/** Match the gift lines on a bill against the gifts it earned. */
export function matchGifts(earned: EarnedGift[], giftLines: { variant: string; qty: number }[]) {
  const left = new Map<string, number>();
  for (const g of giftLines) left.set(String(g.variant), (left.get(String(g.variant)) || 0) + g.qty);
  const given: { offer: string; name: string; variant: string; qty: number }[] = [];
  const missing: { offer: string; name: string; qty: number; rewards: string[] }[] = [];
  for (const e of earned) {
    let need = e.qty;
    for (const v of e.rewards) {
      const have = left.get(v) || 0;
      if (!have || !need) continue;
      const take = Math.min(have, need);
      left.set(v, have - take); need -= take;
      given.push({ offer: e.offer, name: e.name, variant: v, qty: take });
    }
    if (need > 0) missing.push({ offer: e.offer, name: e.name, qty: need, rewards: e.rewards });
  }
  const extra = [...left.entries()].filter(([, q]) => q > 0).map(([variant, qty]) => ({ variant, qty }));
  return { given, missing, extra };
}


/* ---------------- Purchase GST (front / back calculation) ---------------- */
export const GST_RATES = [0, 0.25, 3, 5, 12, 18, 28] as const;
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const r4 = (n: number) => Math.round((n + Number.EPSILON) * 10000) / 10000;
/**
 * One purchase line.
 * Front calculation (inclusive=false): the rate is before GST → GST is added on top.
 * Back calculation (inclusive=true): the rate already includes GST → GST is taken out, so the line total equals qty × rate exactly.
 * costPrice is always the exclusive unit cost (kept to 4 decimals so the GST matches the supplier invoice).
 */
export function purchaseLine(qty: number, rate: number, gstRate: number, inclusive: boolean) {
  const q = Math.max(0, qty || 0), p = Math.max(0, rate || 0), g = Math.max(0, gstRate || 0);
  if (inclusive) {
    const total = r2(q * p);
    const taxable = r2((total * 100) / (100 + g));
    return { costPrice: r4((p * 100) / (100 + g)), taxable, tax: r2(total - taxable), total };
  }
  const taxable = r2(q * p), tax = r2((taxable * g) / 100);
  return { costPrice: r4(p), taxable, tax, total: r2(taxable + tax) };
}
