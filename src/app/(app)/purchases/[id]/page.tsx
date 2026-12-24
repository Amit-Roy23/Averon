"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { use, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileText, Wallet, Barcode, Trash2, Upload } from "lucide-react";
import { Badge, Button, Card, DataTable, Field, Input, Loading, Modal, PageHeader, Select, useToast } from "@/components/ui";
import { useSession } from "@/components/session";
import { api, useApi } from "@/lib/client";
import { fmtDate, inr, ymd } from "@/lib/format";
import { PAYMENT_LABEL } from "@/lib/constants";

export default function PurchaseDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, mutate } = useApi<any>(`/api/purchases/${id}`);
  const { can, user } = useSession();
  const { toast, confirm } = useToast();
  const router = useRouter();
  const [pay, setPay] = useState<any>(null);
  if (!data) return <Loading />;
  const p = data.purchase;
  const due = p.total - p.paidAmount;
  async function addPayment() {
    try { await api(`/api/purchases/${id}/payment`, { body: { ...pay, amount: Number(pay.amount) } }); toast("Payment recorded"); setPay(null); mutate(); }
    catch (e) { toast((e as Error).message, "error"); }
  }
  async function del() {
    if (!(await confirm({ title: "Delete this purchase?", text: "Its quantities will be removed from stock. This fails if the stock was already sold.", danger: true, confirmText: "Delete" }))) return;
    try { await api(`/api/purchases/${id}`, { method: "DELETE" }); toast("Purchase deleted"); router.push("/purchases"); } catch (e) { toast((e as Error).message, "error"); }
  }
  async function upload(file: File) {
    try { const fd = new FormData(); fd.append("file", file); const r = await api("/api/files", { form: fd }); await api(`/api/purchases/${id}`, { method: "PUT", body: { attachment: r.file } }); toast("Attached"); mutate(); }
    catch (e) { toast((e as Error).message, "error"); }
  }
  return (
    <div>
      <PageHeader back="/purchases" title={p.number} subtitle={`${p.supplier?.name} · Inv ${p.supplierInvoiceNo || "—"} · ${fmtDate(p.invoiceDate)} · ${p.location?.name}`}
        actions={<>
          <Badge tone={p.paymentStatus === "paid" ? "green" : p.paymentStatus === "partial" ? "amber" : "red"}>{p.paymentStatus}</Badge>
          {p.attachment?.fileId ? <a href={`/api/files/${p.attachment.fileId}`} target="_blank" rel="noreferrer"><Button variant="outline" icon={<FileText className="h-4 w-4" />}>Invoice copy</Button></a>
            : can("purchases.manage") && <label className="cursor-pointer"><input type="file" accept="application/pdf,image/*" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} /><span className="inline-flex h-11 items-center gap-2 rounded-xl border border-cream-300 bg-white px-4 text-sm font-medium hover:bg-brand-50"><Upload className="h-4 w-4" />Attach invoice</span></label>}
          <Link href={`/barcodes?purchase=${p._id}`}><Button variant="outline" icon={<Barcode className="h-4 w-4" />}>Print labels</Button></Link>
          {can("purchases.manage") && due > 0.01 && <Button icon={<Wallet className="h-4 w-4" />} onClick={() => setPay({ amount: String(due), mode: "bank", reference: "", date: ymd() })}>Record payment</Button>}
          {user.role === "admin" && <Button variant="ghost" icon={<Trash2 className="h-4 w-4" />} onClick={del}>Delete</Button>}
        </>} />
      <div className="grid gap-5 xl:grid-cols-[1fr_320px]">
        <Card padded={false} title="Items">
          <DataTable rows={p.items} rowKey={(r: any) => r.variant} columns={[
            { key: "n", header: "Item", cell: (r: any) => <div><div className="font-medium">{r.name}</div><div className="text-xs text-ink-500">{r.barcode} · HSN {r.hsn || "—"}</div></div> },
            { key: "q", header: "Qty", className: "text-right", cell: (r: any) => r.qty },
            { key: "c", header: "Rate", className: "text-right", cell: (r: any) => <div>{inr(r.rate ?? r.costPrice)}<div className="text-[11px] text-ink-500">{r.inclusive ? `incl. GST · cost ${inr(r.costPrice)}` : "excl. GST"}</div></div> },
            { key: "tx", header: "Taxable", className: "text-right", cell: (r: any) => inr(r.taxable) },
            { key: "g", header: "GST", className: "text-right", cell: (r: any) => `${r.gstRate}%` },
            { key: "t", header: "Total", className: "text-right", cell: (r: any) => <b>{inr(r.total)}</b> },
          ]} mobile={(r: any) => <div className="flex justify-between"><div><div className="font-medium">{r.name}</div><div className="text-xs text-ink-500">{r.qty} × {inr(r.rate ?? r.costPrice)} {r.inclusive ? `incl. ${r.gstRate}% GST` : `+ ${r.gstRate}% GST`}</div></div><b>{inr(r.total)}</b></div>} />
        </Card>
        <div className="space-y-4">
          <Card title="Amounts">
            <dl className="space-y-1.5 text-sm">
              <div className="flex justify-between"><dt>Taxable</dt><dd>{inr(p.taxable)}</dd></div>
              <div className="flex justify-between"><dt>GST</dt><dd>{inr(p.tax)}</dd></div>
              {p.otherCharges > 0 && <div className="flex justify-between"><dt>Other charges</dt><dd>{inr(p.otherCharges)}</dd></div>}
              <div className="flex justify-between border-t border-cream-200 pt-2 font-semibold"><dt>Total</dt><dd>{inr(p.total)}</dd></div>
              <div className="flex justify-between text-emerald-700"><dt>Paid</dt><dd>{inr(p.paidAmount)}</dd></div>
              <div className="flex justify-between font-semibold text-red-700"><dt>Due</dt><dd>{inr(due)}</dd></div>
            </dl>
            {p.dueDate && <p className="mt-2 text-xs text-ink-500">Due by {fmtDate(p.dueDate)}</p>}
          </Card>
          <Card title="Payments">
            {p.payments.length ? p.payments.map((x: any, i: number) => (
              <div key={i} className="flex justify-between py-1.5 text-sm"><span>{fmtDate(x.date)} · {PAYMENT_LABEL[x.mode] || x.mode}{x.reference ? ` · ${x.reference}` : ""}</span><b>{inr(x.amount)}</b></div>
            )) : <p className="text-sm text-ink-500">No payments yet.</p>}
          </Card>
          {p.notes && <Card title="Notes"><p className="text-sm">{p.notes}</p></Card>}
        </div>
      </div>
      <Modal open={!!pay} onClose={() => setPay(null)} title="Record supplier payment" size="sm" footer={<><Button variant="ghost" onClick={() => setPay(null)}>Cancel</Button><Button onClick={addPayment}>Save</Button></>}>
        {pay && <div className="grid gap-3">
          <Field label="Amount"><Input inputMode="decimal" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} /></Field>
          <Field label="Date"><Input type="date" value={pay.date} onChange={(e) => setPay({ ...pay, date: e.target.value })} /></Field>
          <Field label="Mode"><Select value={pay.mode} onChange={(e) => setPay({ ...pay, mode: e.target.value })}>{["bank", "upi", "cash", "card", "other"].map((m) => <option key={m} value={m}>{PAYMENT_LABEL[m]}</option>)}</Select></Field>
          <Field label="Reference / UTR"><Input value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} /></Field>
        </div>}
      </Modal>
    </div>
  );
}
