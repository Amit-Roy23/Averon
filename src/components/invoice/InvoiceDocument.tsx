/* eslint-disable @typescript-eslint/no-explicit-any */
import "./invoice.css";
import { amountInWords, fmtDate, inr, num } from "@/lib/format";
import { taxSummary } from "@/lib/billing";
import { stateName } from "@/lib/states";
import { PAYMENT_LABEL } from "@/lib/constants";
import { templateById } from "./templates";

type Doc = {
  kind: "invoice" | "credit_note";
  number: string; date: string | Date; location: any; customer: any; placeOfSupply?: string; interState?: boolean; saleType?: string;
  items: any[]; totals: any; payments?: any[]; changeReturned?: number; salespersonName?: string; createdByName?: string;
  refNumber?: string; status?: string; notes?: string; promo?: any; creditNoteApplied?: any; validTill?: string | Date;
  offers?: { kind: string; name: string; amount?: number; qty?: number; item?: string; note?: string }[];
};
export type Biz = { businessName?: string; tagline?: string };

export function saleToDoc(s: any): Doc {
  return { kind: "invoice", number: s.number, date: s.createdAt, location: s.location, customer: s.customerSnapshot || {}, placeOfSupply: s.placeOfSupply,
    interState: s.interState, saleType: s.saleType, offers: s.offers,
    items: (s.items || []).map((i: any) => ({
      ...i, name: i.kind === "gift" ? `GIFT: ${i.name}` : i.name,
      note: i.kind === "gift" ? `Free gift – ${i.giftOffer || "offer"} (MRP ₹1 incl. GST)` : i.discountLabel && i.discountLabel !== "Item discount" ? `Offer: ${i.discountLabel}${i.freeQty ? ` – ${i.freeQty} free` : ""}` : i.kind === "bag" ? "Shopping bag" : undefined,
    })),
    totals: s.totals, payments: s.payments, changeReturned: s.changeReturned,
    salespersonName: s.salespersonName, createdByName: s.createdByName, status: s.status, notes: s.notes, promo: s.promo, creditNoteApplied: s.creditNoteApplied };
}
export function creditNoteToDoc(c: any): Doc {
  const total = c.amount;
  return { kind: "credit_note", number: c.number, date: c.createdAt, location: c.location, customer: c.customerSnapshot || {}, interState: c.interState,
    items: c.items.map((i: any) => ({ ...i, unitPrice: i.qty ? i.total / i.qty : 0, net: i.total })),
    totals: { taxable: c.taxable, cgst: c.cgst, sgst: c.sgst, igst: c.igst, tax: (c.cgst || 0) + (c.sgst || 0) + (c.igst || 0), total, grandTotal: total, roundOff: 0, qty: c.items.reduce((a: number, i: any) => a + i.qty, 0) },
    refNumber: c.saleNumber, status: c.status, validTill: c.validTill, notes: c.reason };
}

const attrsText = (a: any) => Object.entries(a || {}).filter(([k, v]) => v && k !== "colorCode").map(([, v]) => v).join(" · ");

function Lotus({ size = 34, light }: { size?: number; light?: boolean }) {
  return (
    <svg width={size} height={size * 0.83} viewBox="0 0 48 40">
      <circle cx="24" cy="3" r="2" fill="#d1a94a" />
      <path d="M24 7c4.5 5.5 6.5 10.5 6.5 15S28 30 24 33c-4-3-6.5-6.5-6.5-11S19.5 12.5 24 7z" fill={light ? "#f5e9c8" : "#7a1426"} />
      <path d="M6 18c7.5-.5 13 3 16 9 .8 1.7 1.4 3.7 2 6-6 .3-11-1.8-14.5-5.5C7.4 25.3 6.3 22 6 18zM42 18c-7.5-.5-13 3-16 9-.8 1.7-1.4 3.7-2 6 6 .3 11-1.8 14.5-5.5 2.1-2.2 3.2-5.5 3.5-9.5z" fill="#d1a94a" />
    </svg>
  );
}

function Brand({ biz, light, center }: { biz: Biz; light?: boolean; center?: boolean }) {
  return (
    <div className="brand" style={center ? { justifyContent: "center" } : undefined}>
      <Lotus light={light} />
      <div>
        <div className="brand-name serif">{biz.businessName || "Averon"}</div>
        <div className="brand-tag">{biz.tagline || "Sarees & Ethnic Wear"}</div>
      </div>
    </div>
  );
}

function StoreLines({ l }: { l: any }) {
  return (
    <>
      {l?.legalName && l.legalName !== l.name && <div className="b">{l.legalName}</div>}
      <div>{l?.name}</div>
      {l?.address && <div>{l.address}{l.city ? `, ${l.city}` : ""}{l.pincode ? ` - ${l.pincode}` : ""}</div>}
      {(l?.phone || l?.email) && <div>{[l.phone && `Ph: ${l.phone}`, l.email].filter(Boolean).join(" · ")}</div>}
      {l?.gstin && <div className="b">GSTIN: {l.gstin}</div>}
      <div>State: {stateName(l?.stateCode)} ({l?.stateCode})</div>
    </>
  );
}

function docTitle(d: Doc) {
  if (d.kind === "credit_note") return "Credit Note";
  return d.saleType === "b2b" || d.location?.gstin ? "Tax Invoice" : "Retail Invoice";
}

function Meta({ d }: { d: Doc }) {
  return (
    <table className="meta" style={{ width: "auto" }}>
      <tbody>
        <tr><td>{d.kind === "credit_note" ? "Credit Note No." : "Invoice No."}</td><td className="b">{d.number}</td></tr>
        <tr><td>Date</td><td>{fmtDate(d.date, true)}</td></tr>
        {d.refNumber && <tr><td>Against Invoice</td><td>{d.refNumber}</td></tr>}
        {d.kind === "invoice" && <tr><td>Place of Supply</td><td>{stateName(d.placeOfSupply)} ({d.placeOfSupply})</td></tr>}
        {d.validTill && <tr><td>Valid till</td><td>{fmtDate(d.validTill)}</td></tr>}
        {d.salespersonName && <tr><td>Sales by</td><td>{d.salespersonName}</td></tr>}
      </tbody>
    </table>
  );
}

function Customer({ d }: { d: Doc }) {
  const c = d.customer || {};
  return (
    <>
      <div className="b">{c.businessName || c.name || "Walk-in Customer"}</div>
      {c.businessName && c.name && <div>{c.name}</div>}
      {c.phone && <div>Mobile: {c.phone}</div>}
      {c.address && <div>{c.address}</div>}
      {c.gstin && <div className="b">GSTIN: {c.gstin}</div>}
      {c.stateCode && <div>State: {stateName(c.stateCode)} ({c.stateCode})</div>}
    </>
  );
}

function Items({ d, compact }: { d: Doc; compact?: boolean }) {
  return (
    <table className="items">
      <thead>
        <tr>
          <th style={{ width: 22 }}>#</th><th>Item</th>{!compact && <th>HSN</th>}<th className="r">Qty</th>
          {!compact && <th className="r">MRP</th>}<th className="r">Rate</th><th className="r">Disc.</th>{!compact && <th className="r">Taxable</th>}
          <th className="r">GST</th><th className="r">Amount</th>
        </tr>
      </thead>
      <tbody>
        {d.items.map((i, n) => (
          <tr key={n}>
            <td>{n + 1}</td>
            <td>
              <div className="b">{i.name?.replace(/\s\(.*\)$/, "")}</div>
              <div className="attrs">{[attrsText(i.attrs), i.barcode].filter(Boolean).join(" · ")}{compact && i.hsn ? ` · HSN ${i.hsn}` : ""}</div>
              {i.note && <div className="attrs" style={{ fontStyle: "italic" }}>{i.note}</div>}
              {i.returnedQty > 0 && <div className="attrs" style={{ color: "#b91c1c" }}>Returned: {i.returnedQty}</div>}
            </td>
            {!compact && <td>{i.hsn}</td>}
            <td className="r">{i.qty}</td>
            {!compact && <td className="r">{i.mrp ? num(i.mrp) : ""}</td>}
            <td className="r">{num(i.unitPrice)}</td>
            <td className="r">{(i.lineDiscount || 0) + (i.billDiscount || 0) ? num((i.lineDiscount || 0) + (i.billDiscount || 0)) : "–"}</td>
            {!compact && <td className="r">{num(i.taxable)}</td>}
            <td className="r">{i.gstRate}%</td>
            <td className="r b">{num(i.total ?? i.net)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function TaxTable({ d }: { d: Doc }) {
  const rows = taxSummary(d.items);
  return (
    <table className="tax">
      <thead><tr><th>HSN</th><th>Rate</th><th>Taxable</th>{d.interState ? <th>IGST</th> : <><th>CGST</th><th>SGST</th></>}</tr></thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}><td>{r.hsn}</td><td>{r.rate}%</td><td>{num(r.taxable)}</td>
            {d.interState ? <td>{num(r.igst)}</td> : <><td>{num(r.cgst)}</td><td>{num(r.sgst)}</td></>}</tr>
        ))}
      </tbody>
    </table>
  );
}

function Totals({ d }: { d: Doc }) {
  const t = d.totals || {};
  const disc = (t.itemDiscount || 0);
  return (
    <table className="totals">
      <tbody>
        {d.kind === "invoice" && <tr><td>Gross Amount ({t.qty} pcs)</td><td>{inr(t.gross)}</td></tr>}
        {disc > 0 && <tr><td>Item Discount</td><td>– {inr(disc)}</td></tr>}
        {t.customerDiscount > 0 && <tr><td>Customer Discount</td><td>– {inr(t.customerDiscount)}</td></tr>}
        {t.promoDiscount > 0 && <tr><td>Promo {d.promo?.code}</td><td>– {inr(t.promoDiscount)}</td></tr>}
        <tr><td>Taxable Value</td><td>{inr(t.taxable)}</td></tr>
        {d.interState ? <tr><td>IGST</td><td>{inr(t.igst)}</td></tr> : <><tr><td>CGST</td><td>{inr(t.cgst)}</td></tr><tr><td>SGST</td><td>{inr(t.sgst)}</td></tr></>}
        {!!t.roundOff && <tr><td>Round Off</td><td>{t.roundOff > 0 ? "+" : ""}{num(t.roundOff)}</td></tr>}
        <tr className="grand"><td>{d.kind === "credit_note" ? "Credit Amount" : "Grand Total"}</td><td>{inr(t.grandTotal)}</td></tr>
      </tbody>
    </table>
  );
}

function Payments({ d }: { d: Doc }) {
  if (!d.payments?.length) return null;
  return (
    <div className="sm" style={{ marginTop: 6 }}>
      <span className="mut">Paid by: </span>
      {d.payments.map((p, i) => <span key={i}>{i ? ", " : ""}{PAYMENT_LABEL[p.mode] || p.mode} {inr(p.amount)}{p.reference ? ` (${p.reference})` : ""}</span>)}
      {d.changeReturned ? <span> · Change returned {inr(d.changeReturned)}</span> : null}
      <OffersLine d={d} />
    </div>
  );
}

/** Offers applied on the bill: discount schemes (amount saved) and gifts given */
function OffersLine({ d, thermal }: { d: Doc; thermal?: boolean }) {
  const o = d.offers || [];
  if (!o.length) return null;
  const text = o.map((x) => x.kind === "gift" ? (x.qty ? `Gift (${x.name}): ${x.item || "gift"} × ${x.qty}` : `${x.name}: ${x.note || "gift not given"}`) : `${x.name}: saved ${inr(x.amount || 0)}`);
  if (thermal) return <>{text.map((t, i) => <div key={i}>* {t}</div>)}</>;
  return <div style={{ marginTop: 4 }}><span className="mut">Offers: </span>{text.join(" · ")}</div>;
}

function FooterBlock({ d, biz }: { d: Doc; biz: Biz }) {
  const l = d.location || {};
  return (
    <>
      <div className="words"><span className="mut" style={{ fontStyle: "normal" }}>Amount in words: </span>{amountInWords(d.totals?.grandTotal || 0)}</div>
      <div className="foot">
        <div className="terms">
          {d.kind === "credit_note"
            ? "This credit note can be redeemed against future purchases at our store. No cash refund. Redemption requires OTP verification on the registered mobile number."
            : l.terms}
          {l.bankDetails && <div style={{ marginTop: 6 }}><b>Bank:</b> {l.bankDetails}</div>}
          {l.upiId && <div><b>UPI:</b> {l.upiId}</div>}
        </div>
        <div className="sign"><div className="sm">For {l.legalName || biz.businessName || "Averon"}</div><div className="ln">Authorised Signatory</div></div>
      </div>
      {l.footerNote && <div className="thanks serif">{l.footerNote}</div>}
      <div className="sm mut c" style={{ marginTop: 6 }}>{d.createdByName ? `Billed by ${d.createdByName} · ` : ""}This is a computer generated document.</div>
    </>
  );
}

function Cancelled({ d }: { d: Doc }) {
  return d.status === "cancelled" ? <div className="c" style={{ margin: "8px 0" }}><span className="stamp">CANCELLED</span></div> : null;
}

/* ---------------- A4 / A5 templates ---------------- */
function A4({ d, biz, t }: { d: Doc; biz: Biz; t: number }) {
  const compact = t === 6;
  const title = docTitle(d);
  const body = (
    <>
      <Cancelled d={d} />
      <div className="parties">
        <div className="box"><h4>{d.kind === "credit_note" ? "Issued to" : "Bill to"}</h4><Customer d={d} /></div>
        <div className="box"><h4>Details</h4><Meta d={d} /></div>
      </div>
      <Items d={d} compact={compact} />
      <div className="bottom">
        <div>{!compact && <TaxTable d={d} />}<Payments d={d} />{d.notes && <div className="sm" style={{ marginTop: 6 }}><span className="mut">Note: </span>{d.notes}</div>}</div>
        <Totals d={d} />
      </div>
      <FooterBlock d={d} biz={biz} />
    </>
  );

  if (t === 1) return (
    <div className={`inv a4 t1`}>
      <div className="band"><Brand biz={biz} light /><div className="r"><div className="title">{title}</div><div style={{ fontSize: 10, opacity: .9 }}>{d.number}</div></div></div>
      <div className="band-bottom" />
      <div className="hdr"><div className="sm"><StoreLines l={d.location} /></div></div>
      {body}
    </div>
  );
  if (t === 2) return (
    <div className="inv a4 t2">
      <div className="c b" style={{ letterSpacing: 2, marginBottom: 4 }}>{title.toUpperCase()}</div>
      <div className="frame">
        <div className="hdr"><Brand biz={biz} /><div className="r sm"><StoreLines l={d.location} /></div></div>
        <div className="parties" style={{ padding: 0 }}>
          <div className="box"><h4>Bill to</h4><Customer d={d} /></div>
          <div className="box"><h4>Invoice details</h4><Meta d={d} /></div>
        </div>
        <div style={{ padding: 0 }}><Items d={d} /></div>
        <div className="bottom" style={{ marginTop: 0 }}><div><TaxTable d={d} /><Payments d={d} /></div><Totals d={d} /></div>
        <div><FooterBlock d={d} biz={biz} /></div>
      </div>
      <Cancelled d={d} />
    </div>
  );
  if (t === 3) return (
    <div className="inv a4 t3">
      <div className="hdr"><Brand biz={biz} /><div className="r"><div className="title">{title}</div><div className="mut">{d.number}</div></div></div>
      <div className="rule" />
      <div className="sm mut"><StoreLines l={d.location} /></div>
      {body}
    </div>
  );
  if (t === 4) return (
    <div className="inv a4 t4"><div className="frame">
      <div className="hdr"><Brand biz={biz} center /><div className="sm" style={{ marginTop: 6 }}><StoreLines l={d.location} /></div>
        <div className="rule" style={{ width: 260 }} /><div className="title">{title}</div></div>
      {body}
    </div></div>
  );
  if (t === 5) return (
    <div className="inv a4 t5">
      <div className="side">
        <Brand biz={biz} light />
        <h4>From</h4><div className="sm"><StoreLines l={d.location} /></div>
        <h4>{d.kind === "credit_note" ? "Issued to" : "Bill to"}</h4><div className="sm"><Customer d={d} /></div>
        <h4>Details</h4><div className="sm" style={{ color: "#f5e9c8" }}><Meta d={d} /></div>
      </div>
      <div className="main">
        <div className="title">{title}</div><div className="mut" style={{ marginBottom: 12 }}>{d.number} · {fmtDate(d.date, true)}</div>
        <Cancelled d={d} />
        <Items d={d} compact />
        <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 10, marginTop: 12 }}><TaxTable d={d} /><Totals d={d} /><Payments d={d} /></div>
        <FooterBlock d={d} biz={biz} />
      </div>
    </div>
  );
  // 6: compact A5
  return (
    <div className="inv a5 t3">
      <div className="hdr"><Brand biz={biz} /><div className="r"><div className="title" style={{ fontSize: 13 }}>{title}</div><div className="sm mut"><StoreLines l={d.location} /></div></div></div>
      <div className="rule" />
      {body}
    </div>
  );
}

/* ---------------- Thermal ---------------- */
function Thermal({ d, biz, w }: { d: Doc; biz: Biz; w: 80 | 58 }) {
  const t = d.totals || {};
  const l = d.location || {};
  const c = d.customer || {};
  return (
    <div className={`inv th ${w === 80 ? "th80" : "th58"}`}>
      <div className="center">
        <div className="bn">{biz.businessName || "Averon"}</div>
        <div style={{ fontSize: 8, letterSpacing: 2 }}>{(biz.tagline || "Sarees & Ethnic Wear").toUpperCase()}</div>
        <div>{l.name}</div>
        {l.address && <div>{l.address}</div>}
        {l.phone && <div>Ph: {l.phone}</div>}
        {l.gstin && <div>GSTIN: {l.gstin}</div>}
        <div className="dash" />
        <div className="b">{docTitle(d).toUpperCase()}</div>
      </div>
      {d.status === "cancelled" && <div className="center b">*** CANCELLED ***</div>}
      <div>No: {d.number}</div>
      <div>Date: {fmtDate(d.date, true)}</div>
      {d.refNumber && <div>Inv: {d.refNumber}</div>}
      {(c.name || c.phone) && <div>Cust: {c.businessName || c.name} {c.phone ? `(${c.phone})` : ""}</div>}
      {c.gstin && <div>GSTIN: {c.gstin}</div>}
      {d.salespersonName && <div>Sales: {d.salespersonName}</div>}
      <div className="dash" />
      <table>
        <tbody>
          {d.items.map((i, n) => (
            <tr key={n}><td colSpan={3} style={{ paddingTop: 3 }}>
              <div className="b">{i.name}</div>
              {i.note && <div style={{ fontSize: "0.9em" }}>{i.note}</div>}
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span>{i.qty} x {num(i.unitPrice)}{(i.lineDiscount || 0) + (i.billDiscount || 0) ? ` -${num((i.lineDiscount || 0) + (i.billDiscount || 0))}` : ""} @{i.gstRate}%</span>
                <span className="b">{num(i.total ?? i.net)}</span>
              </div>
            </td></tr>
          ))}
        </tbody>
      </table>
      <div className="dash" />
      <table><tbody>
        {d.kind === "invoice" && <tr><td>Items/Qty</td><td className="r">{d.items.length}/{t.qty}</td></tr>}
        {d.kind === "invoice" && <tr><td>Gross</td><td className="r">{num(t.gross)}</td></tr>}
        {(t.itemDiscount || 0) + (t.customerDiscount || 0) + (t.promoDiscount || 0) > 0 && <tr><td>Discount</td><td className="r">-{num((t.itemDiscount || 0) + (t.customerDiscount || 0) + (t.promoDiscount || 0))}</td></tr>}
        <tr><td>Taxable</td><td className="r">{num(t.taxable)}</td></tr>
        {d.interState ? <tr><td>IGST</td><td className="r">{num(t.igst)}</td></tr> : <><tr><td>CGST</td><td className="r">{num(t.cgst)}</td></tr><tr><td>SGST</td><td className="r">{num(t.sgst)}</td></tr></>}
        {!!t.roundOff && <tr><td>Round off</td><td className="r">{num(t.roundOff)}</td></tr>}
      </tbody></table>
      <div className="dash" />
      <div style={{ display: "flex", justifyContent: "space-between" }} className="big"><span>{d.kind === "credit_note" ? "CREDIT" : "TOTAL"}</span><span>₹{num(t.grandTotal)}</span></div>
      {d.payments?.map((p, i) => <div key={i} style={{ display: "flex", justifyContent: "space-between" }}><span>{PAYMENT_LABEL[p.mode] || p.mode}</span><span>{num(p.amount)}</span></div>)}
      {d.changeReturned ? <div style={{ display: "flex", justifyContent: "space-between" }}><span>Change</span><span>{num(d.changeReturned)}</span></div> : null}
      {d.validTill && <div>Valid till: {fmtDate(d.validTill)}</div>}
      {!!d.offers?.length && <><div className="dash" /><OffersLine d={d} thermal /></>}
      <div className="dash" />
      <div className="center" style={{ fontSize: w === 80 ? 9 : 8 }}>{d.kind === "credit_note" ? "Redeemable on next purchase. No cash refund. OTP required." : l.terms}</div>
      {l.footerNote && <div className="center b" style={{ marginTop: 6 }}>{l.footerNote}</div>}
    </div>
  );
}

export function InvoiceDocument({ doc, biz, template }: { doc: Doc; biz: Biz; template: number }) {
  const t = templateById(template);
  if (t.paper === "80mm") return <Thermal d={doc} biz={biz} w={80} />;
  if (t.paper === "58mm") return <Thermal d={doc} biz={biz} w={58} />;
  return <A4 d={doc} biz={biz} t={t.id} />;
}
