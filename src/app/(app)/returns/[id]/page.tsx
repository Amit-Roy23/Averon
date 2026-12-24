"use client";
import { storePrinters } from "@/components/invoice/templates";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { use } from "react";
import { Ban } from "lucide-react";
import { Badge, Button, Card, Loading, PageHeader, useToast } from "@/components/ui";
import { useSession } from "@/components/session";
import { DocumentView } from "@/components/invoice/DocumentView";
import { creditNoteToDoc } from "@/components/invoice/InvoiceDocument";
import { api, useApi } from "@/lib/client";
import { fmtDate, inr } from "@/lib/format";

export default function CreditNoteDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, mutate } = useApi<any>(`/api/credit-notes/${id}`);
  const { settings, user } = useSession();
  const { toast, confirm } = useToast();
  if (!data) return <Loading />;
  const c = data.creditNote;
  async function cancel() {
    if (!(await confirm({ title: "Cancel credit note?", text: "Returned items will be removed from stock again and the invoice items restored.", danger: true, confirmText: "Cancel credit note" }))) return;
    try { await api(`/api/credit-notes/${id}`, { method: "DELETE" }); toast("Credit note cancelled"); mutate(); } catch (e) { toast((e as Error).message, "error"); }
  }
  return (
    <div>
      <PageHeader back="/returns" title={c.number} subtitle={`Against ${c.saleNumber} · ${fmtDate(c.createdAt, true)}`}
        actions={<>
          <Badge tone={c.status === "active" ? "green" : c.status === "cancelled" ? "red" : "gray"}>{c.status}</Badge>
          {user.role === "admin" && c.status === "active" && !c.redemptions?.length && <Button variant="danger" icon={<Ban className="h-4 w-4" />} onClick={cancel}>Cancel</Button>}
        </>} />
      <div className="grid gap-5 xl:grid-cols-[1fr_320px]">
        <DocumentView doc={creditNoteToDoc(c)} biz={settings || {}} template={c.location?.invoiceTemplate || 1} printers={storePrinters(c.location)} whatsappUrl={`/api/credit-notes/${c._id}/whatsapp`} phone={c.customerSnapshot?.phone} allowTemplateSwitch />
        <Card title="Balance">
          <div className="font-display text-4xl font-bold text-brand-800">{inr(c.balance)}</div>
          <div className="text-sm text-ink-500">of {inr(c.amount)} · valid till {fmtDate(c.validTill)}</div>
          {c.redemptions?.length > 0 && (
            <ul className="mt-4 space-y-2 text-sm">
              {c.redemptions.map((r: any, i: number) => <li key={i} className="flex justify-between"><span>{r.saleNumber}<span className="block text-xs text-ink-500">{fmtDate(r.at, true)}</span></span><span>– {inr(r.amount)}</span></li>)}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
