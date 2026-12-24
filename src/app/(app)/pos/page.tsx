"use client";
import { storePrinters } from "@/components/invoice/templates";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ScanBarcode, Camera, Search, Minus, Plus, Trash2, User, TicketPercent, Wallet, CheckCircle2, X, Receipt, BadgePercent,
  ShieldCheck, ChevronRight, Building2, PackageSearch, Loader2, RotateCcw, Gift, Lock, Sparkles,
} from "lucide-react";
import { clsx } from "clsx";
import { Badge, Button, Empty, Field, Input, Loading, Modal, Segmented, Select, useDebounced, useToast, Textarea, useClickOutside } from "@/components/ui";
import { useSession } from "@/components/session";
import { CameraScanner } from "@/components/BarcodeScanner";
import { DocumentView } from "@/components/invoice/DocumentView";
import { AddressLabelButton } from "@/components/AddressLabel";
import { saleToDoc } from "@/components/invoice/InvoiceDocument";
import { api, useApi } from "@/lib/client";
import { computeBill, applyOffers, type TaxSlab, type ItemKind, type EarnedGift } from "@/lib/billing";
import { inr, num, round2 } from "@/lib/format";
import { PAYMENT_LABEL } from "@/lib/constants";
import { GSTIN_RE, STATES } from "@/lib/states";

type CartItem = {
  key: string; variant: string; product: string; barcode: string; name: string; attrs: Record<string, string>; hsn: string;
  qty: number; mrp: number; retailPrice: number; wholesalePrice: number; discountPct: number; taxInclusive: boolean; slabs: TaxSlab[];
  stock: number; salesperson: string;
  kind: ItemKind; brand?: string; category?: string; subcategory?: string; gift?: boolean; giftOffer?: string;
};
type Customer = { _id?: string; phone: string; name: string; email?: string; gstin?: string; businessName?: string; address?: string; stateCode?: string; discountPct?: number };
type Pay = { mode: string; amount: string; reference?: string };
const emptyCustomer: Customer = { phone: "", name: "" };

/** Barcode lookup result → cart line */
function toCartItem(r: any, qty: number, extra: Partial<CartItem> = {}): CartItem {
  const v = r.variant;
  return {
    key: v._id, variant: v._id, product: r.product._id, barcode: v.barcode, name: r.product.name, attrs: v.attrs || {}, hsn: r.hsn,
    qty, mrp: v.mrp, retailPrice: v.retailPrice, wholesalePrice: v.wholesalePrice, discountPct: v.discountPct || 0,
    taxInclusive: r.product.taxInclusive !== false, slabs: r.slabs, stock: r.stock, salesperson: "",
    kind: r.product.kind || "regular", brand: r.product.brand, category: r.product.category, subcategory: r.product.subcategory, ...extra,
  };
}

function attrLine(a: Record<string, string>) { return Object.entries(a || {}).filter(([k, v]) => v && k !== "colorCode").map(([, v]) => v).join(" · "); }

function PosInner() {
  const { activeLoc, can, settings, user } = useSession();
  const { toast, prompt } = useToast();
  const router = useRouter();
  const sp = useSearchParams();
  const editId = sp.get("edit");
  const location = activeLoc?._id;

  const [saleType, setSaleType] = useState<"b2c" | "b2b">("b2c");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customer, setCustomer] = useState<Customer>(emptyCustomer);
  const [custLoading, setCustLoading] = useState(false);
  const [custFound, setCustFound] = useState<boolean | null>(null);
  const [salesperson, setSalesperson] = useState("");
  const [promo, setPromo] = useState<any>(null);
  const [promoInput, setPromoInput] = useState("");
  const [cn, setCn] = useState<{ number: string; balance: number; token: string; amount: number } | null>(null);
  const [payments, setPayments] = useState<Pay[]>([{ mode: "cash", amount: "" }]);
  const [notes, setNotes] = useState("");
  const [scan, setScan] = useState("");
  const [scanBusy, setScanBusy] = useState(false);
  const [camera, setCamera] = useState(false);
  const [search, setSearch] = useState("");
  const [checkout, setCheckout] = useState(false);
  const [cnModal, setCnModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<any>(null);
  const [editing, setEditing] = useState<any>(null);
  const [giftChoice, setGiftChoice] = useState<Record<string, string>>({}); // offer → chosen gift variant
  const scanRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);

  const { data: spData } = useApi<{ salespeople: any[] }>(location ? `/api/salespeople?active=1&location=${location}` : null);
  const salespeople = (spData?.salespeople || []).filter((s) => s.active && (!s.location || s.location?._id === location));
  // approved discount schemes & gift offers live at this store
  const { data: offerData } = useApi<any>(location ? `/api/offers/active?location=${location}` : null, { refreshInterval: 120000 });
  const offersRef = useRef<any>(null);
  offersRef.current = offerData;

  // ---------- add items ----------
  const earnedRef = useRef<EarnedGift[]>([]);
  const addVariant = useCallback((r: any) => {
    const v = r.variant;
    if (!r.active) { toast(`${r.product.name} is inactive`, "error"); return; }
    if (r.product.kind === "gift") {
      // gift items are never billed on their own: scanning one only picks which gift an earned offer gives
      const e = earnedRef.current.find((g) => g.rewards.includes(v._id));
      if (!e) { toast(`${r.product.name} is a gift item. It is added automatically when the bill meets a gift offer.`, "error"); return; }
      if (r.stock <= 0) { toast(`${r.product.name} is out of stock`, "error"); return; }
      setGiftChoice((g) => ({ ...g, [e.offer]: v._id }));
      toast(`Gift for “${e.name}”: ${r.product.name}`);
      return;
    }
    setCart((c) => {
      const i = c.findIndex((x) => x.variant === v._id);
      if (i >= 0) {
        const n = [...c]; n[i] = { ...n[i], qty: n[i].qty + 1 };
        if (n[i].qty > n[i].stock) toast(`Only ${n[i].stock} in stock for ${n[i].name}`, "info");
        return n;
      }
      if (r.stock <= 0) toast(`${r.product.name} shows no stock at this store`, "info");
      return [toCartItem(r, 1), ...c];
    });
  }, [toast]);

  const lookup = useCallback(async (code: string, fromSearch = false) => {
    code = code.trim();
    if (!code) return;
    setScanBusy(true);
    try { addVariant(await api(`/api/products/lookup?barcode=${encodeURIComponent(code)}&location=${location}`)); setScan(""); }
    catch (e) { toast((e as Error).message, "error"); }
    finally { setScanBusy(false); if (!fromSearch) scanRef.current?.focus(); }
  }, [addVariant, location, toast]);

  // ---------- customer lookup by phone ----------
  useEffect(() => {
    const p = customer.phone.replace(/\D/g, "");
    if (p.length !== 10 || customer._id) { if (p.length !== 10) setCustFound(null); return; }
    setCustLoading(true);
    api(`/api/customers?phone=${p}`).then((r) => {
      if (r.customer) { setCustomer({ ...r.customer }); setCustFound(true); if (r.customer.gstin) setSaleType("b2b"); }
      else setCustFound(false);
    }).catch(() => {}).finally(() => setCustLoading(false));
  }, [customer.phone, customer._id]);

  // ---------- edit mode ----------
  useEffect(() => {
    if (!editId) return;
    (async () => {
      try {
        const { sale } = await api(`/api/sales/${editId}`);
        setEditing(sale);
        setSaleType(sale.saleType);
        setCustomer(sale.customerSnapshot?.phone ? { ...sale.customerSnapshot, _id: sale.customer } : emptyCustomer);
        setSalesperson(sale.salesperson || "");
        setNotes(sale.notes || "");
        if (sale.promo?.code) setPromo({ ...sale.promo, locked: true });
        const items: CartItem[] = [];
        const chosen: Record<string, string> = {};
        for (const it of sale.items) {
          const r = await api(`/api/products/lookup?barcode=${encodeURIComponent(it.barcode)}&location=${sale.location._id}`);
          if (r.product.kind === "gift") { for (const o of sale.offers || []) if (o.kind === "gift" && o.item?.startsWith(r.product.name)) chosen[o.ref] = r.variant._id; continue; } // gifts are re-derived
          items.push(toCartItem(r, it.qty, { stock: r.stock + it.qty, salesperson: it.salesperson || "" }));
        }
        setGiftChoice(chosen);
        setCart(items);
        setPayments(sale.payments.filter((p: any) => p.mode !== "credit_note").map((p: any) => ({ mode: p.mode, amount: String(p.amount), reference: p.reference })));
      } catch (e) { toast((e as Error).message, "error"); }
    })();
  }, [editId, toast]);

  // ---------- live bill ----------
  const storeState = activeLoc?.stateCode || "19";
  const custState = customer.gstin && customer.gstin.length >= 2 ? customer.gstin.slice(0, 2) : customer.stateCode;
  const interState = saleType === "b2b" && !!custState && custState !== storeState;
  const priceOf = useCallback((c: CartItem) => (saleType === "b2b" ? c.wholesalePrice || c.retailPrice || c.mrp : c.retailPrice || c.mrp), [saleType]);
  // 1) offers on the purchased items → which gifts the bill has earned
  const offerRun = useMemo(() => applyOffers(cart.map((c) => ({ ...c, unitPrice: priceOf(c) })), {
    discounts: offerData?.discounts || [], gifts: offerData?.gifts || [], customer: customer._id || null,
  }), [cart, priceOf, offerData, customer._id]);
  earnedRef.current = offerRun.gifts;
  // 2) earned gifts become locked bill lines (chosen option, else the first one in stock)
  const giftLines = useMemo(() => {
    const out: CartItem[] = [];
    for (const e of offerRun.gifts) {
      const opts = e.rewards.map((id) => offerData?.rewards?.[id]).filter(Boolean);
      const pick = opts.find((o: any) => o.variant._id === giftChoice[e.offer] && o.stock >= e.qty) || opts.find((o: any) => o.stock >= e.qty) || opts.find((o: any) => o.stock > 0);
      if (!pick) continue;
      const existing = out.find((x) => x.variant === pick.variant._id);
      if (existing) existing.qty += e.qty;
      else out.push(toCartItem(pick, Math.min(e.qty, pick.stock), { key: `gift-${pick.variant._id}`, gift: true, giftOffer: e.name }));
    }
    return out;
  }, [offerRun.gifts, offerData, giftChoice]);
  const missingGifts = offerRun.gifts.filter((e) => !giftLines.some((g) => e.rewards.includes(g.variant)));
  const billCart = useMemo(() => [...cart, ...giftLines], [cart, giftLines]);
  const bill = useMemo(() => computeBill({
    lines: applyOffers(billCart.map((c) => ({ ...c, unitPrice: priceOf(c) })), { discounts: offerData?.discounts || [], customer: customer._id || null }).lines,
    interState, customerDiscountPct: customer.discountPct || 0, promo, discountMode: settings?.discountMode || "both",
  }), [billCart, priceOf, offerData, customer._id, interState, customer.discountPct, promo, settings?.discountMode]);
  const grand = bill.totals.grandTotal;
  const gstRates = [...new Set(bill.lines.map((l) => l.gstRate))].sort((a, b) => a - b);
  const cnAmt = cn ? Math.min(cn.amount, cn.balance, grand) : (editing?.creditNoteApplied?.amount || 0);
  const due = round2(grand - cnAmt);
  const paid = round2(payments.reduce((s, p) => s + (Number(p.amount) || 0), 0));
  const change = round2(paid - due);

  // keep single payment row in sync with due amount
  const autoFill = useRef(true);
  useEffect(() => {
    if (autoFill.current && payments.length === 1) setPayments((p) => [{ ...p[0], amount: due > 0 ? String(due) : "" }]);
  }, [due]); // eslint-disable-line react-hooks/exhaustive-deps

  const focusPhone = () => { if (window.matchMedia("(max-width: 1023px)").matches) setCheckout(true); setTimeout(() => phoneRef.current?.focus(), 80); };
  const setQty = (key: string, qty: number) => setCart((c) => c.map((x) => (x.key === key ? { ...x, qty: Math.max(1, qty) } : x)));
  const remove = (key: string) => setCart((c) => c.filter((x) => x.key !== key));

  function reset() {
    setCart([]); setGiftChoice({}); setCustomer(emptyCustomer); setCustFound(null); setPromo(null); setPromoInput(""); setCn(null);
    setPayments([{ mode: "cash", amount: "" }]); setNotes(""); setSaleType("b2c"); autoFill.current = true; setCheckout(false);
    setTimeout(() => scanRef.current?.focus(), 50);
  }

  async function applyPromo() {
    if (!promoInput.trim()) return;
    try { const r = await api(`/api/promos/validate?code=${encodeURIComponent(promoInput)}&location=${location}`); setPromo(r.promo); toast(`Promo ${r.promo.code} applied`); }
    catch (e) { toast((e as Error).message, "error"); }
  }

  async function complete() {
    if (!location) return toast("Select a store first", "error");
    if (!cart.length) return toast("Add items to the bill", "error");
    if (saleType === "b2b" && !GSTIN_RE.test(customer.gstin || "")) return toast("Enter a valid customer GSTIN for a B2B invoice", "error");
    const phoneOk = customer.phone.replace(/\D/g, "").length >= 10;
    if (!phoneOk && !(editing && !editing.customerSnapshot?.phone)) { focusPhone(); return toast("Customer mobile number is required for every bill", "error"); }
    if (customer.phone && !customer.name.trim()) { focusPhone(); return toast("Enter the customer name", "error"); }
    if (paid + 0.001 < due) return toast(`Collect ${inr(due - paid)} more`, "error");
    const payload = {
      location, saleType, customer: customer.phone ? customer : null, salesperson: salesperson || null,
      items: billCart.map((c) => ({ variant: c.variant, qty: c.qty, salesperson: c.salesperson || null })),
      promoCode: promo?.locked ? undefined : promo?.code, notes,
      payments: payments.filter((p) => Number(p.amount) > 0).map((p) => ({ ...p, amount: Number(p.amount) })),
      creditNote: cn ? { token: cn.token, amount: cnAmt } : null,
    };
    setSaving(true);
    try {
      if (editing) {
        const reason = await prompt({ title: "Reason for editing", text: "Edits to a finalized invoice are recorded in its history.", input: { label: "Reason", required: true }, confirmText: "Save changes" });
        if (reason === null) { setSaving(false); return; }
        await api(`/api/sales/${editing._id}`, { method: "PUT", body: { ...payload, reason } });
        toast("Invoice updated");
        router.push(`/sales/${editing._id}`);
        return;
      }
      const r = await api("/api/sales", { body: payload });
      const full = await api(`/api/sales/${r.sale._id}`);
      setDone({ ...full.sale, change: r.sale.change });
      setCheckout(false);
    } catch (e) { toast((e as Error).message, "error"); }
    finally { setSaving(false); }
  }

  // keyboard shortcuts
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === "F2") { e.preventDefault(); scanRef.current?.focus(); }
      if (e.key === "F4") { e.preventDefault(); phoneRef.current?.focus(); }
      if (e.key === "F9" || (e.ctrlKey && e.key === "Enter")) { e.preventDefault(); if (!done) complete(); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  if (!can("pos")) return <Empty title="No access" text="Your role cannot create bills." />;
  if (!location) return <Empty title="No store selected" text="Create a store in Stores & Godowns or select one from the top bar." />;

  const checkoutPanel = (
    <div className="space-y-4">
      {/* Customer */}
      <section className="rounded-2xl border border-cream-300 bg-white p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 font-semibold"><User className="h-4 w-4 text-brand-600" />Customer</h3>
          {customer.phone && <button onClick={() => { setCustomer(emptyCustomer); setCustFound(null); }} className="text-xs text-ink-500 hover:text-brand-700">Clear</button>}
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div className="relative col-span-2">
            <Input ref={phoneRef} inputMode="tel" placeholder="Customer mobile number * (F4)" value={customer.phone}
              onChange={(e) => setCustomer({ ...emptyCustomer, phone: e.target.value.replace(/[^\d+]/g, "").slice(0, 13), gstin: saleType === "b2b" ? customer.gstin : "" })} />
            {custLoading && <Loader2 className="absolute right-3 top-3 h-4 w-4 animate-spin text-ink-400" />}
            {custFound && <Badge tone="green" className="absolute right-2 top-2.5">Existing</Badge>}
            {custFound === false && <Badge tone="gold" className="absolute right-2 top-2.5">New</Badge>}
          </div>
          {customer.phone.replace(/\D/g, "").length >= 10 && (
            <>
              <Input className="col-span-2" placeholder="Customer name *" value={customer.name} onChange={(e) => setCustomer({ ...customer, name: e.target.value })} />
              {saleType === "b2b" && (
                <>
                  <Input className="col-span-2 uppercase" placeholder="GSTIN *" value={customer.gstin || ""} onChange={(e) => setCustomer({ ...customer, gstin: e.target.value.toUpperCase() })} />
                  <Input className="col-span-2" placeholder="Business name" value={customer.businessName || ""} onChange={(e) => setCustomer({ ...customer, businessName: e.target.value })} />
                </>
              )}
              <Textarea rows={2} className="col-span-2" placeholder={saleType === "b2b" ? "Billing address" : "Address (optional – for delivery / address label)"} value={customer.address || ""} onChange={(e) => setCustomer({ ...customer, address: e.target.value })} />
            </>
          )}
        </div>
        {!!customer.discountPct && <p className="mt-2 flex items-center gap-1 text-xs font-medium text-emerald-700"><BadgePercent className="h-3.5 w-3.5" />Special customer discount {customer.discountPct}%</p>}
        {customer.phone.replace(/\D/g, "").length < 10 && <p className="mt-2 text-xs font-medium text-brand-700">Mobile number is required for every bill. It is used for the WhatsApp invoice, credit notes and customer history.</p>}
      </section>

      {/* Salesperson */}
      <section className="rounded-2xl border border-cream-300 bg-white p-4">
        <Field label="Salesman / Sales girl (for the whole bill)">
          <Select value={salesperson} onChange={(e) => setSalesperson(e.target.value)}>
            <option value="">— Not assigned —</option>
            {salespeople.map((s) => <option key={s._id} value={s._id}>{s.name}{s.code ? ` (${s.code})` : ""}</option>)}
          </Select>
        </Field>
      </section>

      {/* Discounts */}
      <section className="rounded-2xl border border-cream-300 bg-white p-4">
        <h3 className="mb-3 flex items-center gap-2 font-semibold"><TicketPercent className="h-4 w-4 text-brand-600" />Promo &amp; Credit Note</h3>
        {promo ? (
          <div className="flex items-center justify-between rounded-xl bg-emerald-50 px-3 py-2 text-sm">
            <span><b>{promo.code}</b> · {promo.type === "percent" ? `${promo.value}% off` : `${inr(promo.value)} off`}{bill.totals.promoMessage && <span className="block text-xs text-amber-700">{bill.totals.promoMessage}</span>}</span>
            {!promo.locked && <button onClick={() => setPromo(null)} className="rounded p-1 hover:bg-emerald-100"><X className="h-4 w-4" /></button>}
          </div>
        ) : (
          <div className="flex gap-2">
            <Input placeholder="Promo code" className="uppercase" value={promoInput} onChange={(e) => setPromoInput(e.target.value.toUpperCase())} onKeyDown={(e) => e.key === "Enter" && applyPromo()} />
            <Button variant="outline" onClick={applyPromo}>Apply</Button>
          </div>
        )}
        <div className="mt-2.5">
          {cn ? (
            <div className="flex items-center justify-between rounded-xl bg-gold-50 px-3 py-2 text-sm">
              <span><b>{cn.number}</b> · using {inr(cnAmt)} <span className="text-xs text-ink-500">(balance {inr(cn.balance)})</span></span>
              <button onClick={() => setCn(null)} className="rounded p-1 hover:bg-gold-100"><X className="h-4 w-4" /></button>
            </div>
          ) : editing?.creditNoteApplied?.amount ? (
            <div className="rounded-xl bg-gold-50 px-3 py-2 text-sm">Credit note {editing.creditNoteApplied.number} · {inr(editing.creditNoteApplied.amount)} (kept)</div>
          ) : (
            <Button variant="ghost" size="sm" className="w-full border border-dashed border-cream-300" icon={<ShieldCheck className="h-4 w-4" />} onClick={() => setCnModal(true)}>Adjust credit note (CN no. + OTP)</Button>
          )}
        </div>
      </section>

      {/* Totals */}
      <section className="rounded-2xl border border-cream-300 bg-white p-4 text-sm">
        <dl className="space-y-1.5">
          <Row label={`Gross (${bill.totals.qty} pcs)`} value={inr(bill.totals.gross)} />
          {bill.totals.itemDiscount + bill.totals.customerDiscount + bill.totals.promoDiscount === 0 && <Row label="Discount" value={inr(0)} />}
          {bill.totals.itemDiscount > 0 && <Row label="Item discount" value={`– ${inr(bill.totals.itemDiscount)}`} tone="green" />}
          {bill.totals.customerDiscount > 0 && <Row label={`Customer discount (${customer.discountPct}%)`} value={`– ${inr(bill.totals.customerDiscount)}`} tone="green" />}
          {bill.totals.promoDiscount > 0 && <Row label={`Promo ${promo?.code}`} value={`– ${inr(bill.totals.promoDiscount)}`} tone="green" />}
          <Row label="Taxable value" value={inr(bill.totals.taxable)} />
          {interState ? <Row label={`IGST${gstRates.length === 1 ? ` @ ${gstRates[0]}%` : ""}`} value={inr(bill.totals.igst)} />
            : <><Row label={`CGST${gstRates.length === 1 ? ` @ ${gstRates[0] / 2}%` : ""}`} value={inr(bill.totals.cgst)} /><Row label={`SGST${gstRates.length === 1 ? ` @ ${gstRates[0] / 2}%` : ""}`} value={inr(bill.totals.sgst)} /></>}
          {gstRates.length > 1 && <Row label={`GST (${gstRates.map((r) => `${r}%`).join(", ")})`} value={inr(bill.totals.tax)} />}
          {bill.totals.itemDiscount + bill.totals.customerDiscount + bill.totals.promoDiscount > 0 && <Row label="You save" value={inr(bill.totals.itemDiscount + bill.totals.customerDiscount + bill.totals.promoDiscount)} tone="green" />}
          {!!bill.totals.roundOff && <Row label="Round off" value={num(bill.totals.roundOff)} />}
        </dl>
        <div className="gold-rule my-3" />
        <div className="flex items-baseline justify-between"><span className="font-medium">Grand total</span><span className="font-display text-3xl font-bold text-brand-800">{inr(grand)}</span></div>
        {cnAmt > 0 && <div className="mt-1 flex justify-between text-sm"><span>Credit note</span><span>– {inr(cnAmt)}</span></div>}
        {cnAmt > 0 && <div className="mt-1 flex justify-between font-semibold"><span>To collect</span><span>{inr(due)}</span></div>}
      </section>

      {/* Payment */}
      <section className="rounded-2xl border border-cream-300 bg-white p-4">
        <h3 className="mb-3 flex items-center gap-2 font-semibold"><Wallet className="h-4 w-4 text-brand-600" />Payment</h3>
        <div className="space-y-2">
          {payments.map((p, i) => (
            <div key={i} className="flex gap-2">
              <Select className="w-[120px] shrink-0" value={p.mode} onChange={(e) => setPayments(payments.map((x, j) => (j === i ? { ...x, mode: e.target.value } : x)))}>
                {["cash", "upi", "card", "bank", "other"].map((m) => <option key={m} value={m}>{PAYMENT_LABEL[m]}</option>)}
              </Select>
              <Input inputMode="decimal" placeholder="Amount" value={p.amount} onChange={(e) => { autoFill.current = false; setPayments(payments.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x))); }} />
              {p.mode !== "cash" && <Input placeholder="Ref / UTR" className="hidden sm:block" value={p.reference || ""} onChange={(e) => setPayments(payments.map((x, j) => (j === i ? { ...x, reference: e.target.value } : x)))} />}
              {payments.length > 1 && <Button variant="ghost" size="icon" onClick={() => setPayments(payments.filter((_, j) => j !== i))}><X className="h-4 w-4" /></Button>}
            </div>
          ))}
        </div>
        <div className="mt-2.5 flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => { autoFill.current = false; const rest = round2(due - paid); setPayments([...payments, { mode: "upi", amount: rest > 0 ? String(rest) : "" }]); }}>+ Split payment</Button>
          {["cash", "upi", "card"].map((m) => (
            <Button key={m} size="sm" variant={payments.length === 1 && payments[0].mode === m ? "secondary" : "ghost"} onClick={() => { autoFill.current = true; setPayments([{ mode: m, amount: String(due) }]); }}>All {PAYMENT_LABEL[m]}</Button>
          ))}
        </div>
        <div className={clsx("mt-3 flex justify-between rounded-xl px-3 py-2 text-sm font-medium", change >= 0 ? "bg-cream-100" : "bg-red-50 text-red-700")}>
          <span>{change >= 0 ? "Change to return" : "Balance to collect"}</span><span>{inr(Math.abs(change))}</span>
        </div>
        <Textarea className="mt-3 min-h-[60px]" placeholder="Note on invoice (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </section>

      <Button size="lg" variant="primary" className="h-14 w-full text-base" loading={saving} disabled={!cart.length} onClick={complete} icon={<CheckCircle2 className="h-5 w-5" />}>
        {editing ? "Save invoice changes" : `Complete bill · ${inr(grand)}`}
      </Button>
      <p className="hidden text-center text-xs text-ink-400 lg:block">F2 scan · F4 customer · F9 complete</p>
    </div>
  );

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-4">
      <div className="min-w-0">
        {/* Top controls */}
        <div className="card mb-3 p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="font-display text-2xl font-semibold text-brand-800">{editing ? `Edit ${editing.number}` : "New Bill"}</h1>
              <p className="text-xs text-ink-500">{activeLoc?.name} · {user.name}</p>
            </div>
            <Segmented value={saleType} onChange={(v) => setSaleType(v)} options={[{ value: "b2c", label: "B2C Retail" }, { value: "b2b", label: <span className="flex items-center gap-1"><Building2 className="h-3.5 w-3.5" />B2B Wholesale</span> }]} />
          </div>
          <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); lookup(scan); }}>
            <div className="relative flex-1">
              <ScanBarcode className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-brand-600" />
              <input ref={scanRef} autoFocus className="input h-12 pl-11 text-base" placeholder="Scan or type barcode, press Enter (F2)" value={scan} onChange={(e) => setScan(e.target.value)} />
              {scanBusy && <Loader2 className="absolute right-3 top-3.5 h-5 w-5 animate-spin text-ink-400" />}
            </div>
            <Button type="button" variant="outline" size="icon" className="h-12 w-12" onClick={() => setCamera(true)} aria-label="Camera"><Camera className="h-5 w-5" /></Button>
          </form>
          <ProductSearch location={location} value={search} onChange={setSearch} inCart={Object.fromEntries(cart.map((c) => [c.variant, c.qty]))} onPick={(r) => lookup(r.variant.barcode, true)} />
        </div>

        {/* Cart */}
        <div className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-cream-200 px-4 py-3">
            <span className="font-semibold">Items <span className="text-ink-400">({cart.length}{giftLines.length ? ` + ${giftLines.length} gift` : ""})</span></span>
            {(offerData?.info?.discounts?.length > 0 || offerData?.info?.gifts?.length > 0) && <span className="hidden text-xs text-ink-500 sm:inline"><BadgePercent className="mr-1 inline h-3.5 w-3.5 text-emerald-600" />{[...(offerData.info.discounts || []), ...(offerData.info.gifts || [])].map((x: any) => x.name).join(" · ")}</span>}
            {cart.length > 0 && !editing && <Button size="sm" variant="ghost" icon={<RotateCcw className="h-4 w-4" />} onClick={reset}>Clear</Button>}
          </div>
          {!cart.length ? (
            <Empty icon={<ScanBarcode className="h-7 w-7" />} title="Scan an item to start billing" text="Use a USB barcode scanner, the camera button, or search by name / article number." />
          ) : (
            <ul className="divide-y divide-cream-200">
              {cart.map((c) => {
                const line = bill.lines.find((l) => l.key === c.key);
                const price = saleType === "b2b" ? c.wholesalePrice || c.retailPrice : c.retailPrice || c.mrp;
                return (
                  <li key={c.key} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate font-medium">{c.name}</div>
                          <div className="truncate text-xs text-ink-500">{[attrLine(c.attrs), c.barcode].filter(Boolean).join(" · ")}</div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                            <span className="text-ink-700">{inr(price)}</span>
                            {c.kind === "bag" && <Badge tone="gray">Shopping bag</Badge>}
                            {c.mrp > price && <span className="text-ink-400 line-through">MRP {inr(c.mrp)}</span>}
                            {c.qty > c.stock && <Badge tone="red">Stock {c.stock}</Badge>}
                          </div>
                          {line && (
                            <div className="mt-1.5 grid grid-cols-2 gap-1.5 text-[11px] sm:flex sm:flex-wrap">
                              <span className={clsx("rounded-lg px-2 py-1", line.lineDiscount + line.billDiscount > 0 ? "bg-emerald-50 text-emerald-800" : "bg-cream-100 text-ink-500")}>
                                {line.discountLabel && line.discountLabel !== "Item discount" ? <><BadgePercent className="mr-0.5 inline h-3 w-3" />{line.discountLabel} </> : "Discount "}
                                {line.freeQty > 0 ? `${line.freeQty} free ` : line.discountPct > 0 ? `${line.discountPct}% ` : line.discountFlat > 0 ? `${inr(line.discountFlat)}/pc ` : ""}
                                <b>{line.lineDiscount + line.billDiscount > 0 ? `– ${inr(round2(line.lineDiscount + line.billDiscount))}` : "nil"}</b>
                                {line.billDiscount > 0 && <span className="text-emerald-700"> (incl. bill disc. {inr(line.billDiscount)})</span>}
                              </span>
                              <span className="rounded-lg bg-sky-50 px-2 py-1 text-sky-800">GST <b>{line.gstRate}%</b> · {inr(line.tax)} <span className="text-sky-700">({c.taxInclusive ? "incl." : "extra"})</span></span>
                            </div>
                          )}
                        </div>
                        <button onClick={() => remove(c.key)} className="rounded-lg p-1.5 text-ink-400 hover:bg-red-50 hover:text-red-600 sm:hidden"><Trash2 className="h-4 w-4" /></button>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-3 sm:justify-end">
                      <Select className="h-9 w-[120px] py-1 text-xs sm:w-[150px]" value={c.salesperson} onChange={(e) => setCart(cart.map((x) => (x.key === c.key ? { ...x, salesperson: e.target.value } : x)))}>
                        <option value="">Salesperson: bill</option>
                        {salespeople.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
                      </Select>
                      <div className="flex items-center rounded-xl border border-cream-300">
                        <button className="p-2 text-ink-700 hover:bg-cream-100" onClick={() => setQty(c.key, c.qty - 1)}><Minus className="h-4 w-4" /></button>
                        <input className="w-10 bg-transparent text-center text-sm font-semibold outline-none" inputMode="numeric" value={c.qty} onChange={(e) => setQty(c.key, Number(e.target.value.replace(/\D/g, "")) || 1)} />
                        <button className="p-2 text-ink-700 hover:bg-cream-100" onClick={() => setQty(c.key, c.qty + 1)}><Plus className="h-4 w-4" /></button>
                      </div>
                      <div className="w-[5.5rem] text-right font-semibold sm:w-24">{inr(line?.total || 0)}</div>
                      <button onClick={() => remove(c.key)} className="hidden rounded-lg p-1.5 text-ink-400 hover:bg-red-50 hover:text-red-600 sm:block"><Trash2 className="h-4 w-4" /></button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {(giftLines.length > 0 || missingGifts.length > 0 || offerRun.hints.length > 0) && (
            <div className="space-y-2 border-t border-cream-200 bg-gold-50/50 px-4 py-3">
              {giftLines.map((g) => {
                const line = bill.lines.find((l) => l.key === g.key);
                const e = offerRun.gifts.find((x) => x.rewards.includes(g.variant));
                const options = (e?.rewards || []).map((id) => offerData?.rewards?.[id]).filter((o: any) => o && o.stock > 0);
                return (
                  <div key={g.key} className="flex flex-wrap items-center gap-3 rounded-xl border border-gold-300 bg-white px-3 py-2">
                    <Gift className="h-5 w-5 shrink-0 text-brand-700" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">GIFT: {g.name}{attrLine(g.attrs) ? ` (${attrLine(g.attrs)})` : ""}</div>
                      <div className="text-xs text-ink-500">{g.giftOffer} · {g.barcode} · MRP {inr(g.mrp)} incl. GST · stock {g.stock}</div>
                    </div>
                    {options.length > 1 && e && (
                      <Select className="h-9 w-auto py-1 text-xs" value={g.variant} onChange={(ev) => setGiftChoice({ ...giftChoice, [e.offer]: ev.target.value })} aria-label="Choose gift">
                        {options.map((o: any) => <option key={o.variant._id} value={o.variant._id}>{o.label}</option>)}
                      </Select>
                    )}
                    <span className="flex items-center gap-1 text-xs text-ink-500"><Lock className="h-3.5 w-3.5" />× {g.qty}</span>
                    <span className="w-20 text-right text-sm font-semibold">{inr(line?.total || 0)}</span>
                  </div>
                );
              })}
              {missingGifts.map((e) => <p key={e.offer} className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700"><Gift className="mr-1 inline h-3.5 w-3.5" />Bill qualifies for “{e.name}” but the gift is out of stock at this store.</p>)}
              {offerRun.hints.map((h) => <p key={h.offer} className="text-xs text-ink-600"><Sparkles className="mr-1 inline h-3.5 w-3.5 text-gold-600" />Add <b>{inr(h.need)}</b> more (non-discounted items) to get the <b>{h.name}</b> gift (₹{h.nextMin} slab).</p>)}
              <p className="text-[11px] text-ink-400">Gifts are added and removed automatically from the offer rules. Discounted items do not count towards gift value.</p>
            </div>
          )}
        </div>
      </div>

      {/* Desktop checkout panel */}
      <aside className="hidden lg:block"><div className="scrollbar-thin sticky top-[76px] max-h-[calc(100dvh-90px)] overflow-y-auto pb-4">{checkoutPanel}</div></aside>

      {/* Mobile sticky footer */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-cream-300 bg-white/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur lg:hidden">
        <div className="flex items-center gap-3">
          <div className="flex-1"><div className="text-xs text-ink-500">{bill.totals.qty} pcs · Total</div><div className="font-display text-2xl font-bold text-brand-800">{inr(grand)}</div></div>
          <Button size="lg" disabled={!cart.length} onClick={() => setCheckout(true)}>Checkout <ChevronRight className="h-4 w-4" /></Button>
        </div>
      </div>
      <div className="h-24 lg:hidden" />
      <Modal open={checkout} onClose={() => setCheckout(false)} title="Checkout" size="md">{checkoutPanel}</Modal>

      <CameraScanner continuous open={camera} onClose={() => setCamera(false)} onCode={(c) => lookup(c, true)} />
      <CreditNoteRedeem open={cnModal} onClose={() => setCnModal(false)} location={location} onApplied={(x) => { setCn({ ...x, amount: x.balance }); setCnModal(false); }} />

      <Modal open={!!done} onClose={() => { setDone(null); reset(); }} title={<span className="flex items-center gap-2 text-emerald-700"><CheckCircle2 className="h-5 w-5" />Bill saved · {done?.number}</span>} size="lg"
        footer={<><Button variant="ghost" onClick={() => router.push(`/sales/${done._id}`)} icon={<Receipt className="h-4 w-4" />}>Open invoice</Button>{done && <AddressLabelButton sale={done} settings={settings} variant="ghost" />}<Button onClick={() => { setDone(null); reset(); }}>New bill</Button></>}>
        {done && (
          <>
            {done.change > 0 && <div className="mb-3 rounded-xl bg-gold-50 px-4 py-3 text-center"><div className="text-xs uppercase tracking-wider text-gold-700">Return change</div><div className="font-display text-3xl font-bold text-brand-800">{inr(done.change)}</div></div>}
            <DocumentView doc={saleToDoc(done)} biz={settings || {}} template={done.location?.invoiceTemplate || 1} printers={storePrinters(done.location)} whatsappUrl={`/api/sales/${done._id}/whatsapp`}
              phone={done.customerSnapshot?.phone} compactActions
              autoAction={done.location?.afterBillAction && done.location.afterBillAction !== "ask" ? done.location.afterBillAction : null} />
          </>
        )}
      </Modal>
    </div>
  );
}

function Row({ label, value, tone }: { label: string; value: string; tone?: "green" }) {
  return <div className="flex justify-between"><dt className="text-ink-500">{label}</dt><dd className={clsx("font-medium", tone === "green" && "text-emerald-700")}>{value}</dd></div>;
}

function ProductSearch({ location, value, onChange, onPick, inCart }: { location: string; value: string; onChange: (v: string) => void; onPick: (r: any) => void; inCart: Record<string, number> }) {
  const q = useDebounced(value, 250);
  const { data, isLoading } = useApi<{ products: any[] }>(q.length >= 2 ? `/api/products?q=${encodeURIComponent(q)}&location=${location}&limit=20&detail=1` : null);
  const box = useClickOutside(() => value && onChange(""));
  const products = (data?.products || []).map((p) => ({ ...p, variants: p.variants.filter((v: any) => v.active !== false) })).filter((p) => p.variants.length);
  return (
    <div ref={box} className="relative mt-2">
      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
      <input className="input pl-10" placeholder="Search product by name, article no. or brand" value={value} onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && onChange("")} />
      {q.length >= 2 && value && (
        <div className="absolute inset-x-0 top-full z-30 mt-1 max-h-[26rem] overflow-y-auto rounded-2xl border border-cream-300 bg-white shadow-lift">
          {isLoading ? <div className="p-4 text-sm text-ink-500">Searching…</div> : !products.length ? (
            <div className="flex items-center gap-2 p-4 text-sm text-ink-500"><PackageSearch className="h-4 w-4" />No products found</div>
          ) : (
            <>
              <div className="sticky top-0 z-10 flex items-center justify-between border-b border-cream-200 bg-white/95 px-3 py-2 text-xs text-ink-500 backdrop-blur">
                <span>{products.length} product{products.length > 1 ? "s" : ""} · {products.reduce((a, p) => a + p.variants.length, 0)} items · tap an item to add it</span>
                <button className="font-medium text-brand-700 hover:underline" onClick={() => onChange("")}>Done</button>
              </div>
              {products.map((p) => (
                <div key={p._id} className="border-b border-cream-200 p-2 last:border-0">
                  <div className="flex items-baseline justify-between gap-2 px-1.5 pb-1">
                    <span className="min-w-0 truncate font-semibold text-ink-900">{p.name}</span>
                    <span className="shrink-0 text-[11px] text-ink-500">{[p.articleNo, p.brand, p.variants.length > 1 ? `${p.variants.length} variants` : ""].filter(Boolean).join(" · ")}</span>
                  </div>
                  <div className="space-y-1">
                    {p.variants.map((v: any) => {
                      const price = v.retailPrice || v.mrp;
                      const sell = round2(price * (1 - (v.discountPct || 0) / 100));
                      const n = inCart[v._id] || 0;
                      return (
                        <button key={v._id} onClick={() => onPick({ product: p, variant: v })}
                          className={clsx("flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left transition", n ? "border-brand-200 bg-brand-50/60" : "border-transparent hover:border-cream-300 hover:bg-cream-50")}>
                          <span className="min-w-0">
                            <span className="flex flex-wrap items-center gap-1">
                              {v.attrs?.colorCode && <span className="h-3 w-3 rounded-full border border-black/10" style={{ background: v.attrs.colorCode }} />}
                              {attrLine(v.attrs) ? Object.entries(v.attrs).filter(([k, x]) => x && k !== "colorCode").map(([k, x]) => <span key={k} className="rounded-md bg-cream-200 px-1.5 py-0.5 text-xs font-medium text-ink-800">{String(x)}</span>)
                                : <span className="text-xs text-ink-500">Standard</span>}
                              {n > 0 && <Badge tone="gold">In bill × {n}</Badge>}
                            </span>
                            <span className="mt-0.5 block truncate text-[11px] text-ink-500">
                              {v.barcode} · <span className={v.discountPct > 0 ? "text-emerald-700" : ""}>Disc {v.discountPct || 0}%</span> · GST {v.gstRate ?? "–"}%
                              {v.elsewhere?.length > 0 && <> · {v.elsewhere.map((e: any) => `${e.name}: ${e.qty}`).join(", ")}</>}
                            </span>
                          </span>
                          <span className="shrink-0 text-right">
                            <span className="block text-sm font-semibold">{inr(sell)}</span>
                            {sell < (v.mrp || 0) && <span className="block text-[11px] text-ink-400 line-through">{inr(v.mrp)}</span>}
                            <span className={clsx("block text-xs", v.stock > 0 ? "text-emerald-700" : "text-red-600")}>Here: {v.stock}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function CreditNoteRedeem({ open, onClose, location, onApplied }: { open: boolean; onClose: () => void; location: string; onApplied: (x: { number: string; balance: number; token: string }) => void }) {
  const [number, setNumber] = useState("");
  const [info, setInfo] = useState<any>(null);
  const [otp, setOtp] = useState("");
  const [mode, setMode] = useState<"otp" | "here" | "remote">("otp");
  const [mgr, setMgr] = useState({ email: "", password: "" });
  const [remote, setRemote] = useState<"" | "pending" | "rejected">("");
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  useEffect(() => { if (!open) { setNumber(""); setInfo(null); setOtp(""); setMode("otp"); setMgr({ email: "", password: "" }); setRemote(""); } }, [open]);
  const done = (r: any, how: string) => { onApplied({ number: r.number, balance: r.balance, token: r.token }); toast(`Credit note ${r.number} unlocked${how}`); };
  // poll the manager's decision while a remote request is pending
  useEffect(() => {
    if (remote !== "pending" || !info) return;
    const t = setInterval(async () => {
      try {
        const r = await api(`/api/credit-notes/approval?id=${info.creditNote._id}`);
        if (r.status === "approved" && r.token) { clearInterval(t); done(r, ` – approved by ${r.approvedBy}`); }
        else if (r.status === "rejected") { clearInterval(t); setRemote("rejected"); toast(`Rejected by ${r.approvedBy || "manager"}`, "error"); }
      } catch { /* keep polling */ }
    }, 3000);
    return () => clearInterval(t);
  }, [remote, info]); // eslint-disable-line react-hooks/exhaustive-deps
  async function find() {
    if (!number.trim()) { toast("Credit note number is required", "error"); return; }
    setBusy(true);
    try { const r = await api("/api/credit-notes/otp", { body: { number, location } }); setInfo(r); setOtp(""); if (r.sent) toast("OTP sent to customer's WhatsApp"); if (!r.sent) setMode(r.creditNote.canOverride ? "otp" : "here"); }
    catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  }
  async function verify(body: Record<string, unknown>, how = "") {
    setBusy(true);
    try { const r = await api("/api/credit-notes/verify", { body: { id: info.creditNote._id, ...body } }); done(r, r.approvedBy ? ` – approved by ${r.approvedBy}` : how); }
    catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  }
  async function requestRemote() {
    setBusy(true);
    try { await api("/api/credit-notes/approval", { body: { id: info.creditNote._id, location, reason: "Customer could not share OTP" } }); setRemote("pending"); toast("Request sent. Waiting for the manager…"); }
    catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  }
  return (
    <Modal open={open} onClose={onClose} title="Adjust credit note" size="sm">
      {!info ? (
        <form onSubmit={(e) => { e.preventDefault(); find(); }} className="space-y-3">
          <Field label="Credit note number" required hint="Mandatory – printed on the customer's credit note"><Input autoFocus required className="uppercase" value={number} onChange={(e) => setNumber(e.target.value.toUpperCase())} placeholder="CN/AVR1/25-26/0001" /></Field>
          <Button type="submit" className="w-full" loading={busy} disabled={!number.trim()}>Find &amp; send OTP</Button>
          <p className="text-center text-xs text-ink-500">An OTP goes to the customer&apos;s registered mobile. Without the OTP, a manager or admin must approve.</p>
        </form>
      ) : (
        <div className="space-y-3">
          <div className="rounded-xl bg-gold-50 p-3 text-sm">
            <div className="flex items-center justify-between"><span className="font-semibold">{info.creditNote.number}</span><button className="text-xs text-brand-700 underline" onClick={() => { setInfo(null); setRemote(""); }}>Change</button></div>
            <div>{info.creditNote.customer} · {info.creditNote.phone || "no mobile"}</div>
            <div className="mt-1 text-lg font-bold text-brand-800">Balance {inr(info.creditNote.balance)}</div>
          </div>
          {info.message && <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">{info.message}</p>}
          <Segmented className="w-full" value={mode} onChange={setMode} options={[{ value: "otp", label: "Customer OTP" }, { value: "here", label: "Manager here" }, { value: "remote", label: "Ask manager" }]} />
          {mode === "otp" && <>
            {info.devOtp && <p className="text-xs text-ink-500">Development OTP: <b>{info.devOtp}</b></p>}
            <Field label="OTP received by customer"><Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} className="text-center text-xl tracking-[0.5em]" /></Field>
            <Button className="w-full" loading={busy} disabled={otp.length !== 6} onClick={() => verify({ otp })}>Verify &amp; adjust</Button>
            <div className="flex justify-between">
              <Button variant="ghost" size="sm" onClick={find}>Resend OTP</Button>
              {info.creditNote.canOverride && <Button variant="ghost" size="sm" onClick={() => verify({ override: true })}>Approve as manager</Button>}
            </div>
          </>}
          {mode === "here" && (
            <form className="space-y-2.5" onSubmit={(e) => { e.preventDefault(); verify({ manager: mgr }); }}>
              <p className="text-xs text-ink-500">The manager or admin enters their own login to approve this adjustment. They stay signed out; you stay signed in.</p>
              <Input type="email" autoComplete="off" placeholder="Manager email" value={mgr.email} onChange={(e) => setMgr({ ...mgr, email: e.target.value })} />
              <Input type="password" autoComplete="new-password" placeholder="Manager password" value={mgr.password} onChange={(e) => setMgr({ ...mgr, password: e.target.value })} />
              <Button type="submit" className="w-full" loading={busy} disabled={!mgr.email || !mgr.password}>Approve &amp; adjust</Button>
            </form>
          )}
          {mode === "remote" && (
            <div className="space-y-2.5 text-sm">
              {remote === "pending" ? (
                <div className="flex items-center gap-3 rounded-xl border border-cream-300 bg-cream-50 p-3"><span className="h-4 w-4 animate-spin rounded-full border-2 border-brand-600 border-t-transparent" /><span>Waiting for a manager to approve on their phone or computer…</span></div>
              ) : <>
                {remote === "rejected" && <p className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">The manager rejected this request.</p>}
                <p className="text-xs text-ink-500">Sends a request to managers and admins. They see it in the app and approve with one tap; this screen updates automatically.</p>
                <Button className="w-full" loading={busy} onClick={requestRemote}>{remote === "rejected" ? "Request again" : "Send approval request"}</Button>
              </>}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

export default function PosPage() {
  return <Suspense fallback={<Loading />}><PosInner /></Suspense>;
}
