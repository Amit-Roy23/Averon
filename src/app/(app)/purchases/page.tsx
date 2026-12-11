"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Paperclip, ShoppingBag } from "lucide-react";
import { Badge, Button, Card, DataTable, Empty, Input, Loading, PageHeader, SearchInput, Select, Stat, useDebounced } from "@/components/ui";
import { useSession } from "@/components/session";
import { useApi, qs } from "@/lib/client";
import { fmtDate, inr } from "@/lib/format";

const statusTone = (s: string) => (s === "paid" ? "green" : s === "partial" ? "amber" : "red") as "green" | "amber" | "red";

export default function PurchasesPage() {
  const { can, locations } = useSession();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [loc, setLoc] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const dq = useDebounced(q);
  const { data } = useApi<any>(`/api/purchases${qs({ q: dq, status, location: loc, from, to })}`);
  return (
    <div>
      <PageHeader title="Purchases" subtitle="Supplier invoices, stock inward and payment status" actions={can("purchases.manage") && <Link href="/purchases/new"><Button icon={<Plus className="h-4 w-4" />}>New purchase</Button></Link>} />
      {data && <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3"><Stat label="Purchases" value={data.totals.count} /><Stat label="Total value" value={inr(data.totals.amount)} tone="gold" /><Stat label="Outstanding" value={inr(data.totals.due)} tone="green" /></div>}
      <Card padded={false}>
        <div className="grid gap-2 border-b border-cream-200 p-3 sm:grid-cols-2 lg:grid-cols-5">
          <SearchInput value={q} onChange={setQ} placeholder="Purchase or supplier invoice no." />
          <Select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All payments</option><option value="due">Unpaid / partial</option><option value="paid">Paid</option></Select>
          <Select value={loc} onChange={(e) => setLoc(e.target.value)}><option value="">All locations</option>{locations.map((l) => <option key={l._id} value={l._id}>{l.name}</option>)}</Select>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        {!data ? <Loading /> : (
          <DataTable rows={data.purchases} rowKey={(r: any) => r._id} onRowClick={(r: any) => router.push(`/purchases/${r._id}`)}
            empty={<Empty icon={<ShoppingBag className="h-7 w-7" />} title="No purchases found" />}
            columns={[
              { key: "n", header: "Purchase", cell: (r: any) => <div><div className="font-medium">{r.number}</div><div className="text-xs text-ink-500">{fmtDate(r.invoiceDate)}</div></div> },
              { key: "s", header: "Supplier", cell: (r: any) => <div>{r.supplier?.name}<div className="text-xs text-ink-500">Inv: {r.supplierInvoiceNo || "—"}</div></div> },
              { key: "l", header: "Received at", cell: (r: any) => r.location?.name },
              { key: "t", header: "Total", className: "text-right", cell: (r: any) => <b>{inr(r.total)}</b> },
              { key: "d", header: "Due", className: "text-right", cell: (r: any) => inr(r.total - r.paidAmount) },
              { key: "st", header: "Status", cell: (r: any) => <div className="flex items-center gap-1.5"><Badge tone={statusTone(r.paymentStatus)}>{r.paymentStatus}</Badge>{r.attachment?.fileId && <Paperclip className="h-3.5 w-3.5 text-ink-400" />}</div> },
            ]}
            mobile={(r: any) => (
              <div className="flex justify-between gap-3"><div className="min-w-0"><div className="font-medium">{r.supplier?.name}</div><div className="text-xs text-ink-500">{r.number} · {fmtDate(r.invoiceDate)}</div></div>
                <div className="text-right"><div className="font-semibold">{inr(r.total)}</div><Badge tone={statusTone(r.paymentStatus)}>{r.paymentStatus}</Badge></div></div>
            )} />
        )}
      </Card>
    </div>
  );
}
