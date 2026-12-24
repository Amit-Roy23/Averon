"use client";
import { storePrinters } from "@/components/invoice/templates";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { use, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Pencil, Ban, Undo2, History } from "lucide-react";
import { Badge, Button, Card, Loading, PageHeader, useToast } from "@/components/ui";
import { useSession } from "@/components/session";
import { DocumentView } from "@/components/invoice/DocumentView";
import { AddressLabelButton } from "@/components/AddressLabel";
import { saleToDoc } from "@/components/invoice/InvoiceDocument";
import { api, useApi } from "@/lib/client";
import { fmtDate, inr } from "@/lib/format";

export default function SaleDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, mutate } = useApi<any>(`/api/sales/${id}`);
  const { user, settings, can } = useSession();
  const { toast, prompt } = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  if (!data) return <Loading />;
  const s = data.sale;
  const returnable = s.status === "completed" && s.items.some((i: any) => i.qty > (i.returnedQty || 0));

  async function cancel() {
    const reason = await prompt({ title: `Cancel invoice ${s.number}?`, text: "Stock will be added back and any credit note used will be restored. The invoice number stays in records as cancelled.", input: { label: "Reason", required: true }, danger: true, confirmText: "Cancel invoice" });
    if (reason === null) return;
    setBusy(true);
    try { await api(`/api/sales/${id}?reason=${encodeURIComponent(reason)}`, { method: "DELETE" }); toast("Invoice cancelled"); mutate(); }
    catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  }

  return (
    <div>
      <PageHeader back="/sales" title={s.number} subtitle={`${fmtDate(s.createdAt, true)} · ${s.location?.name}`}
        actions={<>
          {s.status === "cancelled" && <Badge tone="red">Cancelled</Badge>}
          {s.status === "completed" && <AddressLabelButton sale={s} settings={settings} />}
          {returnable && can("returns") && <Link href={`/returns?sale=${s._id}`}><Button variant="outline" icon={<Undo2 className="h-4 w-4" />}>Return / Credit note</Button></Link>}
          {user.role === "admin" && s.status === "completed" && <>
            <Button variant="outline" icon={<Pencil className="h-4 w-4" />} onClick={() => router.push(`/pos?edit=${s._id}`)}>Edit</Button>
            <Button variant="danger" loading={busy} icon={<Ban className="h-4 w-4" />} onClick={cancel}>Cancel</Button>
          </>}
        </>} />
      <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
        <div className="min-w-0">
          <DocumentView doc={saleToDoc(s)} biz={settings || {}} template={s.location?.invoiceTemplate || 1} printers={storePrinters(s.location)} whatsappUrl={s.status === "completed" ? `/api/sales/${s._id}/whatsapp` : undefined} phone={s.customerSnapshot?.phone} allowTemplateSwitch />
        </div>
        <div className="space-y-4">
          <Card title="Summary">
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-ink-500">Customer</dt><dd className="text-right">{s.customerSnapshot?.name}<br /><span className="text-xs text-ink-500">{s.customerSnapshot?.phone}</span></dd></div>
              <div className="flex justify-between"><dt className="text-ink-500">Type</dt><dd>{s.saleType === "b2b" ? "B2B (wholesale)" : "B2C (retail)"}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-500">Billed by</dt><dd>{s.createdByName}</dd></div>
              {s.salespersonName && <div className="flex justify-between"><dt className="text-ink-500">Salesperson</dt><dd>{s.salespersonName}</dd></div>}
              <div className="flex justify-between"><dt className="text-ink-500">Grand total</dt><dd className="font-semibold">{inr(s.totals.grandTotal)}</dd></div>
              {s.whatsappSentAt && <div className="flex justify-between"><dt className="text-ink-500">WhatsApp sent</dt><dd>{fmtDate(s.whatsappSentAt, true)}</dd></div>}
            </dl>
            {user.role !== "admin" && <p className="mt-3 rounded-xl bg-cream-100 px-3 py-2 text-xs text-ink-500">Finalized invoices can only be viewed and printed. Contact the administrator for corrections.</p>}
          </Card>
          {data.creditNotes.length > 0 && (
            <Card title="Credit notes">
              {data.creditNotes.map((c: any) => (
                <Link key={c._id} href={`/returns/${c._id}`} className="flex justify-between py-1.5 text-sm hover:text-brand-700"><span>{c.number}</span><span>{inr(c.amount)} <Badge tone={c.status === "active" ? "green" : "gray"}>{c.status}</Badge></span></Link>
              ))}
            </Card>
          )}
          <Card title={<span className="flex items-center gap-2"><History className="h-4 w-4" />History</span>}>
            <ol className="space-y-3 border-l border-cream-300 pl-4 text-sm">
              {s.history?.map((h: any, i: number) => (
                <li key={i} className="relative"><span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-brand-600" />
                  <div className="font-medium capitalize">{h.action}</div><div className="text-xs text-ink-500">{h.userName} · {fmtDate(h.at, true)}</div>{h.note && <div className="text-xs text-ink-700">{h.note}</div>}</li>
              ))}
            </ol>
          </Card>
        </div>
      </div>
    </div>
  );
}
