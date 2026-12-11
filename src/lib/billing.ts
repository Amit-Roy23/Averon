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
    const lineDiscount = round2((gross * Math.min(100, Math.max(0, l.discountPct || 0))) / 100);
    return { gross, lineDiscount, after: round2(gross - lineDiscount) };
  });
  const base = round2(pre.reduce((s, p) => s + p.after, 0));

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
  const out = lines.map((l, i) => {
    const p = pre[i];
    let share = 0;
    if (billDiscount > 0 && base > 0) {
      share = i === lines.length - 1 ? round2(billDiscount - allocated) : round2((billDiscount * p.after) / base);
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
