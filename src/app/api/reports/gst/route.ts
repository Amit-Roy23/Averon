import { Types } from "mongoose";
import { route, locationFilter } from "@/lib/api";
import { Sale, CreditNote, Location } from "@/models";
import { dayRange, round2 } from "@/lib/format";
import { stateName } from "@/lib/states";

/** GSTR-1 style data: B2B, B2C (large & small), credit notes, HSN summary, document summary */
export const GET = route(async ({ req, user }) => {
  const sp = req.nextUrl.searchParams;
  const locs = await locationFilter(user, sp.get("location"));
  const { start, end } = dayRange(sp.get("from")!, sp.get("to") || undefined);
  const f: Record<string, unknown> = { createdAt: { $gte: start, $lte: end } };
  if (locs) f.location = { $in: locs.map((l) => new Types.ObjectId(l)) };
  const sales = await Sale.find(f).select("number createdAt saleType customerSnapshot placeOfSupply interState items totals status location").lean();
  const done = sales.filter((s) => s.status === "completed");
  const r = (n: number) => round2(n);

  const b2b: Record<string, unknown>[] = [];
  const b2cl: Record<string, unknown>[] = [];
  const b2cs = new Map<string, { pos: string; rate: number; taxable: number; igst: number; cgst: number; sgst: number }>();
  const hsn = new Map<string, { hsn: string; rate: number; qty: number; value: number; taxable: number; igst: number; cgst: number; sgst: number }>();
  for (const s of done) {
    const byRate = new Map<number, { taxable: number; igst: number; cgst: number; sgst: number }>();
    for (const it of s.items) {
      const k = it.gstRate || 0;
      const x = byRate.get(k) || { taxable: 0, igst: 0, cgst: 0, sgst: 0 };
      x.taxable += it.taxable || 0; x.igst += it.igst || 0; x.cgst += it.cgst || 0; x.sgst += it.sgst || 0; byRate.set(k, x);
      const hk = `${it.hsn || "NA"}|${k}`;
      const h = hsn.get(hk) || { hsn: it.hsn || "NA", rate: k, qty: 0, value: 0, taxable: 0, igst: 0, cgst: 0, sgst: 0 };
      h.qty += it.qty || 0; h.value += it.total || 0; h.taxable += it.taxable || 0; h.igst += it.igst || 0; h.cgst += it.cgst || 0; h.sgst += it.sgst || 0;
      hsn.set(hk, h);
    }
    const pos = `${s.placeOfSupply}-${stateName(s.placeOfSupply || "")}`;
    const value = s.totals?.grandTotal || 0;
    for (const [rate, x] of byRate) {
      const row = { gstin: s.customerSnapshot?.gstin, name: s.customerSnapshot?.businessName || s.customerSnapshot?.name, number: s.number, date: s.createdAt, value, pos, rate,
        taxable: r(x.taxable), igst: r(x.igst), cgst: r(x.cgst), sgst: r(x.sgst) };
      if (s.saleType === "b2b") b2b.push(row);
      else if (s.interState && value > 100000) b2cl.push(row);
      else {
        const k = `${pos}|${rate}`;
        const y = b2cs.get(k) || { pos, rate, taxable: 0, igst: 0, cgst: 0, sgst: 0 };
        y.taxable += x.taxable; y.igst += x.igst; y.cgst += x.cgst; y.sgst += x.sgst; b2cs.set(k, y);
      }
    }
  }
  const cf: Record<string, unknown> = { createdAt: { $gte: start, $lte: end }, status: { $ne: "cancelled" } };
  if (locs) cf.location = { $in: locs.map((l) => new Types.ObjectId(l)) };
  const cns = await CreditNote.find(cf).lean();
  const cdn = cns.flatMap((c) => {
    const byRate = new Map<number, { taxable: number; igst: number; cgst: number; sgst: number }>();
    for (const i of c.items) { const x = byRate.get(i.gstRate || 0) || { taxable: 0, igst: 0, cgst: 0, sgst: 0 }; x.taxable += i.taxable || 0; x.igst += i.igst || 0; x.cgst += i.cgst || 0; x.sgst += i.sgst || 0; byRate.set(i.gstRate || 0, x); }
    return [...byRate].map(([rate, x]) => ({ type: c.customerSnapshot?.gstin ? "CDNR" : "CDNUR", gstin: c.customerSnapshot?.gstin, name: c.customerSnapshot?.name, number: c.number, date: c.createdAt,
      invoice: c.saleNumber, value: c.amount, rate, taxable: r(x.taxable), igst: r(x.igst), cgst: r(x.cgst), sgst: r(x.sgst) }));
  });
  const nums = sales.map((s) => s.number).sort();
  const locNames = await Location.find(locs ? { _id: { $in: locs } } : {}).select("name gstin").lean();
  const sum = (rows: { taxable: number; igst: number; cgst: number; sgst: number }[]) => ({
    taxable: r(rows.reduce((a, b) => a + b.taxable, 0)), igst: r(rows.reduce((a, b) => a + b.igst, 0)), cgst: r(rows.reduce((a, b) => a + b.cgst, 0)), sgst: r(rows.reduce((a, b) => a + b.sgst, 0)),
  });
  const b2csRows = [...b2cs.values()].map((x) => ({ ...x, taxable: r(x.taxable), igst: r(x.igst), cgst: r(x.cgst), sgst: r(x.sgst) }));
  const hsnRows = [...hsn.values()].map((x) => ({ ...x, value: r(x.value), taxable: r(x.taxable), igst: r(x.igst), cgst: r(x.cgst), sgst: r(x.sgst) })).sort((a, b) => a.hsn.localeCompare(b.hsn));
  return {
    locations: locNames,
    b2b, b2cl, b2cs: b2csRows, cdn, hsn: hsnRows,
    docs: { from: nums[0], to: nums[nums.length - 1], total: sales.length, cancelled: sales.length - done.length, creditNotes: cns.length },
    totals: { b2b: sum(b2b as never), b2cl: sum(b2cl as never), b2cs: sum(b2csRows), cdn: sum(cdn), hsn: sum(hsnRows) },
  };
}, { perm: "reports.gst" });
