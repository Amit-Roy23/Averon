"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ScanBarcode, Plus, Trash2, Upload, FileText, X, PackagePlus, Camera } from "lucide-react";
import { Button, Card, Empty, Field, Input, Modal, PageHeader, Select, Textarea, useToast } from "@/components/ui";
import { useSession } from "@/components/session";
import { ProductForm } from "@/components/ProductForm";
import { SupplierModal } from "@/components/SupplierForm";
import { CameraScanner } from "@/components/BarcodeScanner";
import { api, useApi } from "@/lib/client";
import { inr, round2, ymd } from "@/lib/format";
import { GST_RATES, purchaseLine } from "@/lib/billing";
import { PAYMENT_LABEL } from "@/lib/constants";

type Line = { variant: string; name: string; barcode: string; qty: string; rate: string; inclusive: boolean; gstRate: string; mrp: string; retailPrice: string; wholesalePrice: string; discountPct: string };

export default function NewPurchase() {
  const { locations, activeLoc, user } = useSession();
  const [inclusiveDefault, setInclusiveDefault] = useState(false);
  const router = useRouter();
  const { toast } = useToast();
  const { data: sup, mutate: reloadSup } = useApi<any>("/api/suppliers");
  const [h, setH] = useState({ location: activeLoc?._id || "", supplier: "", supplierInvoiceNo: "", invoiceDate: ymd(), dueDate: "", otherCharges: "", paidAmount: "", paymentMode: "bank", paymentRef: "", notes: "" });
  const [lines, setLines] = useState<Line[]>([]);
  const [scan, setScan] = useState("");
  const [newProduct, setNewProduct] = useState<{ barcode?: string } | null>(null);
  const [supModal, setSupModal] = useState(false);
  const [attachment, setAttachment] = useState<any>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [camera, setCamera] = useState(false);
  const scanRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const addFromProduct = (p: any, variants: any[], slabs?: any[]) => {
    const rate = slabs?.length ? String(slabs[0].rate) : "";
    setLines((ls) => {
      const out = [...ls];
      for (const v of variants) {
        const i = out.findIndex((l) => l.variant === v._id);
        if (i >= 0) { out[i] = { ...out[i], qty: String(Number(out[i].qty) + 1) }; continue; }
        const label = Object.entries(v.attrs || {}).filter(([k, x]) => x && k !== "colorCode").map(([, x]) => x).join(" / ");
        out.push({ variant: v._id, name: label ? `${p.name} (${label})` : p.name, barcode: v.barcode, qty: "1", rate: v.costPrice ? String(inclusiveDefault ? round2(v.costPrice * (1 + (Number(rate) || 0) / 100)) : v.costPrice) : "", inclusive: inclusiveDefault, gstRate: rate,
          mrp: String(v.mrp || ""), retailPrice: String(v.retailPrice || ""), wholesalePrice: String(v.wholesalePrice || ""), discountPct: String(v.discountPct || "") });
      }
      return out;
    });
  };

  async function lookup(code: string) {
    code = code.trim(); if (!code) return;
    try { const r = await api(`/api/products/lookup?barcode=${encodeURIComponent(code)}`); addFromProduct(r.product, [r.variant], r.slabs); setScan(""); }
    catch (e: any) { if (e.status === 404) setNewProduct({ barcode: code }); else toast(e.message, "error"); }
    scanRef.current?.focus();
  }

  async function upload(file: File) {
    setUploading(true);
    try { const fd = new FormData(); fd.append("file", file); const r = await api("/api/files", { form: fd }); setAttachment(r.file); toast("Invoice uploaded"); }
    catch (e) { toast((e as Error).message, "error"); } finally { setUploading(false); }
  }

  const setL = (i: number, p: Partial<Line>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...p } : l)));
  const calc = lines.map((l) => purchaseLine(Number(l.qty) || 0, Number(l.rate) || 0, Number(l.gstRate) || 0, l.inclusive));
  const taxable = round2(calc.reduce((s, c) => s + c.taxable, 0)), tax = round2(calc.reduce((s, c) => s + c.tax, 0));
  const total = round2(taxable + tax + (Number(h.otherCharges) || 0));

  async function save() {
    if (!h.location || !h.supplier) return toast("Select location and supplier", "error");
    if (!lines.length) return toast("Add items", "error");
    const noGst = lines.find((l) => l.gstRate === "");
    if (noGst) return toast(`Select GST % for ${noGst.name} – GST is compulsory`, "error");
    setSaving(true);
    try {
      const r = await api("/api/purchases", { body: { ...h, attachment, items: lines.map((l) => ({ ...l, qty: Number(l.qty), rate: Number(l.rate), gstRate: Number(l.gstRate), ...(user.role !== "admin" ? { discountPct: undefined } : {}) })) } });
      toast(`Purchase ${r.purchase.number} saved – stock added`);
      router.push(`/purchases/${r.purchase._id}`);
    } catch (e) { toast((e as Error).message, "error"); setSaving(false); }
  }

  return (
    <div>
      <PageHeader back="/purchases" title="New purchase" subtitle="Stock is added automatically when you save" />
      <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-5">
          <Card title="Supplier invoice">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Receive into" required><Select value={h.location} onChange={(e) => setH({ ...h, location: e.target.value })}><option value="">Select…</option>{locations.map((l) => <option key={l._id} value={l._id}>{l.name} ({l.type})</option>)}</Select></Field>
              <Field label="Supplier" required>
                <div className="flex gap-2">
                  <Select value={h.supplier} onChange={(e) => setH({ ...h, supplier: e.target.value })}><option value="">Select…</option>{sup?.suppliers.map((s: any) => <option key={s._id} value={s._id}>{s.name}</option>)}</Select>
                  <Button variant="outline" size="icon" className="h-11 w-11 shrink-0" onClick={() => setSupModal(true)}><Plus className="h-4 w-4" /></Button>
                </div>
              </Field>
              <Field label="Supplier invoice no."><Input value={h.supplierInvoiceNo} onChange={(e) => setH({ ...h, supplierInvoiceNo: e.target.value })} /></Field>
              <Field label="Invoice date"><Input type="date" value={h.invoiceDate} onChange={(e) => setH({ ...h, invoiceDate: e.target.value })} /></Field>
              <Field label="Payment due date"><Input type="date" value={h.dueDate} onChange={(e) => setH({ ...h, dueDate: e.target.value })} /></Field>
              <Field label="Invoice copy (PDF / photo)">
                <input ref={fileRef} type="file" accept="application/pdf,image/*" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
                {attachment ? (
                  <div className="flex h-11 items-center justify-between rounded-xl border border-cream-300 px-3 text-sm"><span className="flex min-w-0 items-center gap-2"><FileText className="h-4 w-4 shrink-0 text-brand-600" /><span className="truncate">{attachment.name}</span></span><button onClick={() => setAttachment(null)}><X className="h-4 w-4" /></button></div>
                ) : <Button variant="outline" className="w-full" loading={uploading} onClick={() => fileRef.current?.click()} icon={<Upload className="h-4 w-4" />}>Upload</Button>}
              </Field>
            </div>
          </Card>

          <Card title="Items" padded={false} actions={<Button size="sm" variant="outline" icon={<PackagePlus className="h-4 w-4" />} onClick={() => setNewProduct({})}>New product</Button>}>
            <div className="flex flex-wrap items-center gap-2 border-b border-cream-200 px-3 py-2.5 text-sm">
              <span className="text-ink-600">Supplier rates are</span>
              <div className="inline-flex rounded-xl bg-cream-200 p-1" role="group" aria-label="Rate type">
                {[false, true].map((inc) => (
                  <button key={String(inc)} type="button" aria-pressed={inclusiveDefault === inc} onClick={() => { setInclusiveDefault(inc); setLines(lines.map((l) => ({ ...l, inclusive: inc }))); }}
                    className={`rounded-lg px-3 py-1 font-medium ${inclusiveDefault === inc ? "bg-white text-brand-800 shadow-sm" : "text-ink-600"}`}>{inc ? "Including GST (back calc.)" : "Excluding GST (front calc.)"}</button>
                ))}
              </div>
            </div>
            <form className="flex gap-2 border-b border-cream-200 p-3" onSubmit={(e) => { e.preventDefault(); lookup(scan); }}>
              <div className="relative flex-1"><ScanBarcode className="absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-brand-600" />
                <input ref={scanRef} className="input pl-11" placeholder="Scan supplier barcode / existing product barcode" value={scan} onChange={(e) => setScan(e.target.value)} /></div>
              <Button type="button" variant="outline" size="icon" className="h-11 w-11" onClick={() => setCamera(true)}><Camera className="h-5 w-5" /></Button>
            </form>
            {!lines.length ? <Empty title="No items yet" text="Scan a barcode. Unknown barcodes open the new-product form (branded). For unbranded items click “New product” – barcodes are generated automatically." /> : (
              <div className="divide-y divide-cream-200">
                {lines.map((l, i) => (
                  <div key={l.variant} className="p-3">
                    <div className="mb-2 flex items-start justify-between gap-2">
                      <div className="min-w-0"><div className="truncate font-medium">{l.name}</div><div className="text-xs text-ink-500">{l.barcode}</div></div>
                      <div className="flex items-center gap-2"><span className="font-semibold">{inr(calc[i].total)}</span><button onClick={() => setLines(lines.filter((_, j) => j !== i))} className="rounded-lg p-1.5 text-ink-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button></div>
                    </div>
                    <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
                      <Field label="Qty"><Input inputMode="numeric" value={l.qty} onChange={(e) => setL(i, { qty: e.target.value })} /></Field>
                      <Field label={l.inclusive ? "Rate (incl.)" : "Rate (excl.)"}><Input inputMode="decimal" value={l.rate} onChange={(e) => setL(i, { rate: e.target.value })} /></Field>
                      <Field label="GST % *"><Select className={l.gstRate === "" ? "border-red-400" : ""} value={l.gstRate} onChange={(e) => setL(i, { gstRate: e.target.value })}><option value="">Select</option>{GST_RATES.map((g) => <option key={g} value={g}>{g}%</option>)}</Select></Field>
                      <Field label="MRP"><Input inputMode="decimal" value={l.mrp} onChange={(e) => setL(i, { mrp: e.target.value })} /></Field>
                      <Field label="Retail"><Input inputMode="decimal" value={l.retailPrice} onChange={(e) => setL(i, { retailPrice: e.target.value })} /></Field>
                      <Field label="Wholesale"><Input inputMode="decimal" value={l.wholesalePrice} onChange={(e) => setL(i, { wholesalePrice: e.target.value })} /></Field>
                      {user.role === "admin" && <Field label="Disc %"><Input inputMode="decimal" value={l.discountPct} onChange={(e) => setL(i, { discountPct: e.target.value })} /></Field>}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-500">
                      <button type="button" className="font-medium text-brand-700 hover:underline" onClick={() => setL(i, { inclusive: !l.inclusive })}>{l.inclusive ? "Rate includes GST ↺" : "Rate excludes GST ↺"}</button>
                      <span>Cost excl. GST <b className="text-ink-700">{inr(calc[i].costPrice)}</b></span>
                      <span>Taxable {inr(calc[i].taxable)}</span><span>GST {inr(calc[i].tax)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-4 xl:sticky xl:top-20 xl:self-start">
          <Card title="Totals">
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between"><dt>Taxable</dt><dd>{inr(taxable)}</dd></div>
              <div className="flex justify-between"><dt>GST (input)</dt><dd>{inr(tax)}</dd></div>
              <Field label="Other charges (freight etc.)"><Input inputMode="decimal" value={h.otherCharges} onChange={(e) => setH({ ...h, otherCharges: e.target.value })} /></Field>
              <div className="flex items-baseline justify-between border-t border-cream-200 pt-2"><dt className="font-medium">Total</dt><dd className="font-display text-2xl font-bold text-brand-800">{inr(total)}</dd></div>
            </dl>
          </Card>
          <Card title="Payment">
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <Field label="Paid now"><Input inputMode="decimal" value={h.paidAmount} onChange={(e) => setH({ ...h, paidAmount: e.target.value })} placeholder="0" /></Field>
                <Field label="Mode"><Select value={h.paymentMode} onChange={(e) => setH({ ...h, paymentMode: e.target.value })}>{["bank", "upi", "cash", "card", "other"].map((m) => <option key={m} value={m}>{PAYMENT_LABEL[m]}</option>)}</Select></Field>
              </div>
              <div className="flex gap-2"><Button size="sm" variant="ghost" onClick={() => setH({ ...h, paidAmount: String(total) })}>Fully paid</Button><Button size="sm" variant="ghost" onClick={() => setH({ ...h, paidAmount: "" })}>Unpaid</Button></div>
              <Field label="Reference"><Input value={h.paymentRef} onChange={(e) => setH({ ...h, paymentRef: e.target.value })} /></Field>
              <Field label="Notes"><Textarea value={h.notes} onChange={(e) => setH({ ...h, notes: e.target.value })} /></Field>
            </div>
          </Card>
          <Button size="lg" className="w-full" loading={saving} onClick={save}>Save purchase &amp; add stock</Button>
        </div>
      </div>

      <Modal open={!!newProduct} onClose={() => setNewProduct(null)} title="New product" size="xl">
        {newProduct && <ProductForm compact defaultBarcode={newProduct.barcode} onSaved={(p) => { addFromProduct(p, p.variants); setNewProduct(null); setScan(""); }} />}
      </Modal>
      {supModal && <SupplierModal value={{}} onClose={() => setSupModal(false)} onSaved={(s) => { reloadSup(); setH({ ...h, supplier: s._id }); setSupModal(false); }} />}
      <CameraScanner open={camera} onClose={() => setCamera(false)} onCode={(c) => { setCamera(false); lookup(c); }} />
    </div>
  );
}
