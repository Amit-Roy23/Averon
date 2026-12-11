"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ScanBarcode, MessageCircle } from "lucide-react";
import { Badge, Button, Card, DataTable, Input, Loading, PageHeader, Pager, SearchInput, Select, useDebounced } from "@/components/ui";
import { useSession } from "@/components/session";
import { useApi, qs } from "@/lib/client";
import { fmtDate, inr, ymd } from "@/lib/format";
import { PAYMENT_LABEL } from "@/lib/constants";

export default function SalesPage() {
  const { can, locations, user } = useSession();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [from, setFrom] = useState(ymd(new Date(Date.now() - 6 * 86400000)));
  const [to, setTo] = useState(ymd());
  const [loc, setLoc] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  const { data } = useApi<any>(`/api/sales${qs({ q: dq, from: dq ? undefined : from, to: dq ? undefined : to, location: loc, status, page })}`);
  const stores = locations.filter((l) => l.type === "store" && l.selectable);

  return (
    <div>
      <PageHeader title="Invoices" subtitle="All bills with print, WhatsApp, returns and history" actions={can("pos") && <Link href="/pos"><Button icon={<ScanBarcode className="h-4 w-4" />}>New bill</Button></Link>} />
      <Card padded={false}>
        <div className="grid gap-2 border-b border-cream-200 p-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_1fr]">
          <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Invoice no., mobile, name or barcode" />
          <Input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} />
          <Input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} />
          {user.role !== "operator" || stores.length > 1 ? (
            <Select value={loc} onChange={(e) => setLoc(e.target.value)}><option value="">All stores</option>{stores.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}</Select>
          ) : <div className="hidden lg:block" />}
          <Select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All status</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></Select>
        </div>
        {!data ? <Loading /> : (
          <>
            <DataTable rows={data.sales} rowKey={(r: any) => r._id} onRowClick={(r: any) => router.push(`/sales/${r._id}`)}
              columns={[
                { key: "n", header: "Invoice", cell: (r: any) => <div><div className="font-medium">{r.number}</div><div className="text-xs text-ink-500">{fmtDate(r.createdAt, true)}</div></div> },
                { key: "c", header: "Customer", cell: (r: any) => <div><div>{r.customerSnapshot?.name}</div><div className="text-xs text-ink-500">{r.customerSnapshot?.phone}</div></div> },
                { key: "s", header: "Store", cell: (r: any) => r.location?.name },
                { key: "o", header: "Billed by", cell: (r: any) => <div><div>{r.createdByName}</div>{r.salespersonName && <div className="text-xs text-ink-500">Sales: {r.salespersonName}</div>}</div> },
                { key: "p", header: "Payment", cell: (r: any) => <span className="text-xs">{r.payments?.map((p: any) => PAYMENT_LABEL[p.mode]).join(", ")}</span> },
                { key: "t", header: "Amount", className: "text-right", cell: (r: any) => <div className="font-semibold">{inr(r.totals?.grandTotal)}</div> },
                { key: "st", header: "", cell: (r: any) => <div className="flex gap-1">{r.saleType === "b2b" && <Badge tone="blue">B2B</Badge>}{r.status === "cancelled" && <Badge tone="red">Cancelled</Badge>}{r.whatsappSentAt && <MessageCircle className="h-4 w-4 text-emerald-600" />}</div> },
              ]}
              mobile={(r: any) => (
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0"><div className="font-medium">{r.number}</div><div className="truncate text-xs text-ink-500">{r.customerSnapshot?.name} · {fmtDate(r.createdAt, true)}</div></div>
                  <div className="text-right"><div className="font-semibold">{inr(r.totals?.grandTotal)}</div>{r.status === "cancelled" ? <Badge tone="red">Cancelled</Badge> : r.saleType === "b2b" && <Badge tone="blue">B2B</Badge>}</div>
                </div>
              )} />
            <Pager page={page} total={data.total} limit={data.limit} onPage={setPage} />
          </>
        )}
      </Card>
    </div>
  );
}
