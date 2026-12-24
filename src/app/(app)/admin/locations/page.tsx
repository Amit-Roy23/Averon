"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import { Plus, Store, Warehouse, Printer } from "lucide-react";
import { clsx } from "clsx";
import { Badge, Button, Card, Field, Input, Loading, Modal, PageHeader, Select, Textarea, Toggle, useToast } from "@/components/ui";
import { useSession } from "@/components/session";
import { api, useApi } from "@/lib/client";
import { STATES, stateName } from "@/lib/states";
import { INVOICE_TEMPLATES } from "@/components/invoice/templates";
import { InvoiceDocument } from "@/components/invoice/InvoiceDocument";

const sampleDoc = (loc: any) => ({
  kind: "invoice" as const, number: `${loc.code || "AVR1"}/25-26/00001`, date: new Date(), location: loc, customer: { name: "Priya Sharma", phone: "9876543210" },
  placeOfSupply: loc.stateCode, interState: false, saleType: "b2c", salespersonName: "Rina", createdByName: "Operator",
  items: [
    { name: "Banarasi Katan Silk Saree", attrs: { fabric: "Silk", color: "Maroon" }, barcode: "AV00100001", hsn: "5407", qty: 1, mrp: 12500, unitPrice: 11900, lineDiscount: 0, billDiscount: 0, taxable: 10087.14, gstRate: 18, total: 11900 },
    { name: "Cotton Petticoat", attrs: { size: "L", color: "Red" }, barcode: "AV00100002", hsn: "6208", qty: 2, mrp: 450, unitPrice: 450, lineDiscount: 45, billDiscount: 0, taxable: 771.43, gstRate: 5, total: 855 },
  ],
  totals: { gross: 12800, itemDiscount: 45, taxable: 10858.57, cgst: 926.21, sgst: 926.22, igst: 0, tax: 1852.43, total: 12755, roundOff: 0, grandTotal: 12755, qty: 3 },
  payments: [{ mode: "upi", amount: 12755 }],
});

export default function LocationsPage() {
  const { data, mutate } = useApi<any>("/api/locations");
  const [edit, setEdit] = useState<any>(null);
  const { reload } = useSession();
  if (!data) return <Loading />;
  return (
    <div>
      <PageHeader title="Stores & Godowns" subtitle="Each store has its own GSTIN, invoice series, template and printer"
        actions={<><Button variant="outline" icon={<Warehouse className="h-4 w-4" />} onClick={() => setEdit({ type: "godown", name: "", code: "", stateCode: "19", active: true })}>Add godown</Button>
          <Button icon={<Plus className="h-4 w-4" />} onClick={() => setEdit({ type: "store", name: "", code: "", stateCode: "19", invoiceTemplate: 1, printer: "laser", afterBillAction: "ask", active: true, terms: "Goods once sold will not be taken back for cash. Exchange / credit note within 7 days with invoice.", footerNote: "Thank you for shopping with us!" })}>Add store</Button></>} />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {data.locations.map((l: any) => (
          <button key={l._id} onClick={() => setEdit(l)} className="card p-5 text-left transition hover:border-brand-300">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className={clsx("grid h-11 w-11 place-items-center rounded-xl", l.type === "store" ? "bg-brand-50 text-brand-700" : "bg-gold-50 text-gold-700")}>{l.type === "store" ? <Store className="h-5 w-5" /> : <Warehouse className="h-5 w-5" />}</div>
                <div><div className="font-semibold">{l.name}</div><div className="text-xs text-ink-500">{l.code} · {stateName(l.stateCode)}</div></div>
              </div>
              {!l.active && <Badge tone="red">Inactive</Badge>}
            </div>
            {l.type === "store" && <div className="mt-4 space-y-1 text-sm text-ink-700">
              <div>GSTIN: <b>{l.gstin || "—"}</b></div>
              <div className="flex items-center gap-1.5"><Printer className="h-3.5 w-3.5" />{INVOICE_TEMPLATES.find((t) => t.id === l.invoiceTemplate)?.name} · {l.printer}</div>
            </div>}
          </button>
        ))}
      </div>
      {edit && <LocationModal value={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); mutate(); reload(); }} />}
    </div>
  );
}

function LocationModal({ value, onClose, onSaved }: any) {
  const [l, setL] = useState<any>(value);
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  const { settings } = useSession();
  const set = (k: string) => (e: any) => setL({ ...l, [k]: e.target.value });
  async function save() {
    setBusy(true);
    try { if (l._id) await api(`/api/locations/${l._id}`, { method: "PUT", body: l }); else await api("/api/locations", { body: l }); toast("Saved"); onSaved(); }
    catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  }
  const store = l.type === "store";
  return (
    <Modal open onClose={onClose} title={l._id ? l.name : `New ${l.type}`} size={store ? "full" : "md"} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Save</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Name" required className="sm:col-span-2"><Input value={l.name} onChange={set("name")} /></Field>
        <Field label="Code" required hint="Short, used in invoice numbers"><Input maxLength={6} className="uppercase" value={l.code} onChange={set("code")} /></Field>
        <Field label="State"><Select value={l.stateCode} onChange={set("stateCode")}>{STATES.map((s) => <option key={s.code} value={s.code}>{s.code} – {s.name}</option>)}</Select></Field>
        {store && <>
          <Field label="Legal / business name"><Input value={l.legalName || ""} onChange={set("legalName")} /></Field>
          <Field label="GSTIN"><Input className="uppercase" value={l.gstin || ""} onChange={(e) => setL({ ...l, gstin: e.target.value.toUpperCase(), stateCode: e.target.value.length >= 2 && /^\d\d/.test(e.target.value) ? e.target.value.slice(0, 2) : l.stateCode })} /></Field>
          <Field label="Invoice prefix" hint="Defaults to code"><Input maxLength={6} className="uppercase" value={l.invoicePrefix || ""} onChange={set("invoicePrefix")} /></Field>
          <Field label="Phone"><Input value={l.phone || ""} onChange={set("phone")} /></Field>
        </>}
        <Field label="Address" className="sm:col-span-2"><Input value={l.address || ""} onChange={set("address")} /></Field>
        <Field label="City"><Input value={l.city || ""} onChange={set("city")} /></Field>
        <Field label="PIN code"><Input value={l.pincode || ""} onChange={set("pincode")} /></Field>
        {store && <>
          <Field label="Email"><Input value={l.email || ""} onChange={set("email")} /></Field>
          <Field label="UPI ID (printed)"><Input value={l.upiId || ""} onChange={set("upiId")} /></Field>
          <Field label="Default printer" hint="Both printers can be used at the counter – pick per bill"><Select value={l.printer} onChange={(e) => { const p = e.target.value; setL({ ...l, printer: p, invoiceTemplate: p === "thermal" ? (l.thermalTemplate || 7) : (l.laserTemplate || 1) }); }}><option value="laser">Laser / inkjet (A4/A5)</option><option value="thermal">Thermal receipt</option></Select></Field>
          <Field label="Laser template"><Select value={l.laserTemplate || (l.invoiceTemplate <= 6 ? l.invoiceTemplate : 1)} onChange={(e) => { const v = Number(e.target.value); setL({ ...l, laserTemplate: v, ...(l.printer === "laser" ? { invoiceTemplate: v } : {}) }); }}>{INVOICE_TEMPLATES.filter((t) => t.printer === "laser").map((t) => <option key={t.id} value={t.id}>{t.id}. {t.name}</option>)}</Select></Field>
          <Field label="Thermal template"><Select value={l.thermalTemplate || (l.invoiceTemplate >= 7 ? l.invoiceTemplate : 7)} onChange={(e) => { const v = Number(e.target.value); setL({ ...l, thermalTemplate: v, ...(l.printer === "thermal" ? { invoiceTemplate: v } : {}) }); }}>{INVOICE_TEMPLATES.filter((t) => t.printer === "thermal").map((t) => <option key={t.id} value={t.id}>{t.id}. {t.name}</option>)}</Select></Field>
          <Field label="After saving a bill"><Select value={l.afterBillAction} onChange={set("afterBillAction")}><option value="ask">Ask operator</option><option value="print">Print automatically</option><option value="whatsapp">Send WhatsApp automatically</option><option value="both">Print + WhatsApp</option></Select></Field>
          <Field label="Terms printed on invoice" className="sm:col-span-2"><Textarea value={l.terms || ""} onChange={set("terms")} /></Field>
          <Field label="Footer note" className="sm:col-span-1"><Input value={l.footerNote || ""} onChange={set("footerNote")} /></Field>
          <Field label="Bank details" className="sm:col-span-1"><Input value={l.bankDetails || ""} onChange={set("bankDetails")} /></Field>
        </>}
        <div className="flex items-end pb-2"><Toggle checked={l.active} onChange={(v) => setL({ ...l, active: v })} label="Active" /></div>
      </div>
      {store && (
        <div className="mt-6">
          <h3 className="mb-3 font-semibold">Invoice template</h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {INVOICE_TEMPLATES.filter((t) => t.printer === l.printer).concat(INVOICE_TEMPLATES.filter((t) => t.printer !== l.printer)).map((t) => (
              <button key={t.id} type="button" onClick={() => setL({ ...l, invoiceTemplate: t.id, printer: t.printer, ...(t.printer === "thermal" ? { thermalTemplate: t.id } : { laserTemplate: t.id }) })}
                className={clsx("overflow-hidden rounded-2xl border-2 text-left transition", l.invoiceTemplate === t.id ? "border-brand-600 ring-4 ring-brand-100" : "border-cream-300 hover:border-brand-300")}>
                <div className="relative h-44 overflow-hidden bg-cream-200">
                  <div className="pointer-events-none absolute left-1/2 top-2 origin-top -translate-x-1/2" style={{ transform: `translateX(-50%) scale(${t.paper === "a4" ? 0.2 : t.paper === "a5" ? 0.28 : 0.5})` }}>
                    <InvoiceDocument doc={sampleDoc(l)} biz={settings || {}} template={t.id} />
                  </div>
                </div>
                <div className="p-2.5"><div className="text-sm font-semibold">{t.id}. {t.name}</div><div className="text-xs text-ink-500">{t.paper.toUpperCase()} · {t.description}</div></div>
              </button>
            ))}
          </div>
        </div>
      )}
    </Modal>
  );
}
