"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Undo2, Search, Minus, Plus } from "lucide-react";
import { Badge, Button, Card, DataTable, Field, Input, Loading, PageHeader, SearchInput, Segmented, Select, Textarea, useDebounced, useToast, Empty } from "@/components/ui";
import { api, useApi, qs } from "@/lib/client";
import { fmtDate, inr, round2 } from "@/lib/format";

function NewReturn() {
  const sp = useSearchParams();
  const router = useRouter();
  const { toast } = useToast();
  const [q, setQ] = useState("");
  const [sale, setSale] = useState<any>(null);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [reason, setReason] = useState("");
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const dq = useDebounced(q);
  const { data: found } = useApi<any>(dq.length >= 3 && !sale ? `/api/sales?q=${encodeURIComponent(dq)}&status=completed&limit=10` : null);

  async function load(id: string) {
    try { const r = await api(`/api/sales/${id}`); setSale(r.sale); setQty({}); }
    catch (e) { toast((e as Error).message, "error"); }
  }
  useEffect(() => { const id = sp.get("sale"); if (id) load(id); }, [sp]); // eslint-disable-line react-hooks/exhaustive-deps

  const lines = sale?.items.filter((i: any) => i.qty > (i.returnedQty || 0)) || [];
  const credit = round2(lines.reduce((s: number, i: any) => s + ((qty[i._id] || 0) / i.qty) * i.total, 0));

  async function submit() {
    setBusy(true);
    try {
      const r = await api("/api/credit-notes", { body: { sale: sale._id, items: Object.entries(qty).map(([itemId, q]) => ({ itemId, qty: q })), reason, phone, name } });
      toast(`Credit note ${r.creditNote.number} issued for ${inr(r.creditNote.amount)}`);
      router.push(`/returns/${r.creditNote._id}`);
    } catch (e) { toast((e as Error).message, "error"); setBusy(false); }
  }

  if (!sale) return (
    <Card>
      <p className="mb-3 text-sm text-ink-600">Find the original invoice. Returned items go back into stock and a <b>credit note</b> is issued (no cash refund). The customer can use it on the next purchase with OTP verification.</p>
      <SearchInput autoFocus value={q} onChange={setQ} placeholder="Invoice number or customer mobile" />
      {found && (found.sales.length ? (
        <ul className="mt-3 divide-y divide-cream-200 rounded-xl border border-cream-200">
          {found.sales.map((s: any) => (
            <li key={s._id}><button onClick={() => load(s._id)} className="flex w-full items-center justify-between px-4 py-3 text-left hover:bg-cream-50">
              <span><span className="font-medium">{s.number}</span><span className="block text-xs text-ink-500">{s.customerSnapshot?.name} · {fmtDate(s.createdAt)}</span></span><span className="font-semibold">{inr(s.totals?.grandTotal)}</span>
            </button></li>
          ))}
        </ul>
      ) : <p className="mt-3 text-sm text-ink-500">No invoice found.</p>)}
    </Card>
  );

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
      <Card title={<span>Return against <Link className="text-brand-700 hover:underline" href={`/sales/${sale._id}`}>{sale.number}</Link></span>} actions={<Button size="sm" variant="ghost" onClick={() => setSale(null)}>Change invoice</Button>} padded={false}>
        {!lines.length ? <Empty title="All items of this invoice are already returned" /> : (
          <ul className="divide-y divide-cream-200">
            {lines.map((i: any) => {
              const left = i.qty - (i.returnedQty || 0);
              const v = qty[i._id] || 0;
              return (
                <li key={i._id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0"><div className="font-medium">{i.name}</div><div className="text-xs text-ink-500">{i.barcode} · sold {i.qty} · paid {inr(i.total / i.qty)} each{i.returnedQty ? ` · ${i.returnedQty} already returned` : ""}</div></div>
                  <div className="flex items-center rounded-xl border border-cream-300">
                    <button className="p-2" onClick={() => setQty({ ...qty, [i._id]: Math.max(0, v - 1) })}><Minus className="h-4 w-4" /></button>
                    <span className="w-10 text-center font-semibold">{v}</span>
                    <button className="p-2" onClick={() => setQty({ ...qty, [i._id]: Math.min(left, v + 1) })}><Plus className="h-4 w-4" /></button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      <Card title="Credit note">
        <div className="space-y-3">
          <div className="text-sm text-ink-500">Customer: <b className="text-ink-900">{sale.customerSnapshot?.name}</b> {sale.customerSnapshot?.phone}</div>
          {!sale.customerSnapshot?.phone && (
            <>
              <Field label="Customer mobile" required hint="Needed for OTP when redeeming"><Input inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
              <Field label="Customer name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
            </>
          )}
          <Field label="Reason"><Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Size issue, defect, exchange…" /></Field>
          <div className="flex items-baseline justify-between rounded-xl bg-gold-50 px-4 py-3"><span className="text-sm">Credit amount</span><span className="font-display text-3xl font-bold text-brand-800">{inr(credit)}</span></div>
          <Button className="w-full" size="lg" disabled={credit <= 0} loading={busy} onClick={submit} icon={<Undo2 className="h-4 w-4" />}>Accept return &amp; issue credit note</Button>
          <p className="text-xs text-ink-500">Amount is calculated on the actual price paid (after discounts, incl. GST).</p>
        </div>
      </Card>
    </div>
  );
}

function CreditNotesList() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const dq = useDebounced(q);
  const { data } = useApi<any>(`/api/credit-notes${qs({ q: dq, status })}`);
  return (
    <Card padded={false}>
      <div className="grid gap-2 border-b border-cream-200 p-3 sm:grid-cols-[2fr_1fr]">
        <SearchInput value={q} onChange={setQ} placeholder="Credit note, invoice no. or mobile" />
        <Select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All</option><option value="active">Active</option><option value="redeemed">Redeemed</option><option value="expired">Expired</option><option value="cancelled">Cancelled</option></Select>
      </div>
      {!data ? <Loading /> : (
        <DataTable rows={data.creditNotes} rowKey={(r: any) => r._id} onRowClick={(r: any) => router.push(`/returns/${r._id}`)} empty={<Empty icon={<Undo2 className="h-7 w-7" />} title="No credit notes" />}
          columns={[
            { key: "n", header: "Credit note", cell: (r: any) => <div><div className="font-medium">{r.number}</div><div className="text-xs text-ink-500">{fmtDate(r.createdAt, true)}</div></div> },
            { key: "i", header: "Invoice", cell: (r: any) => r.saleNumber },
            { key: "c", header: "Customer", cell: (r: any) => <div>{r.customerSnapshot?.name}<div className="text-xs text-ink-500">{r.customerSnapshot?.phone}</div></div> },
            { key: "a", header: "Amount", className: "text-right", cell: (r: any) => inr(r.amount) },
            { key: "b", header: "Balance", className: "text-right", cell: (r: any) => <b>{inr(r.balance)}</b> },
            { key: "s", header: "Status", cell: (r: any) => <Badge tone={r.status === "active" ? "green" : r.status === "cancelled" ? "red" : "gray"}>{r.status}</Badge> },
          ]}
          mobile={(r: any) => (
            <div className="flex justify-between gap-3"><div><div className="font-medium">{r.number}</div><div className="text-xs text-ink-500">{r.customerSnapshot?.name} · {fmtDate(r.createdAt)}</div></div>
              <div className="text-right"><div className="font-semibold">{inr(r.balance)}</div><Badge tone={r.status === "active" ? "green" : "gray"}>{r.status}</Badge></div></div>
          )} />
      )}
    </Card>
  );
}

function Inner() {
  const sp = useSearchParams();
  const [tab, setTab] = useState<"new" | "list">(sp.get("sale") ? "new" : "list");
  return (
    <div>
      <PageHeader title="Returns & Credit Notes" subtitle="No cash refunds — returns are settled by credit notes redeemable with OTP"
        actions={<Segmented value={tab} onChange={setTab} options={[{ value: "list", label: "Credit notes" }, { value: "new", label: <span className="flex items-center gap-1"><Search className="h-3.5 w-3.5" />New return</span> }]} />} />
      {tab === "new" ? <NewReturn /> : <CreditNotesList />}
    </div>
  );
}

export default function ReturnsPage() { return <Suspense fallback={<Loading />}><Inner /></Suspense>; }
