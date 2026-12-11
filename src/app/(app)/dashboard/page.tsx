"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { IndianRupee, Receipt, ShoppingBag, Undo2, AlertTriangle, ArrowLeftRight, ScanBarcode, Plus, Wallet, TrendingUp } from "lucide-react";
import { Badge, Button, Card, Empty, Loading, PageHeader, Stat } from "@/components/ui";
import { BarChart } from "@/components/BarChart";
import { useSession } from "@/components/session";
import { useApi } from "@/lib/client";
import { fmtDate, inr } from "@/lib/format";
import { PAYMENT_LABEL } from "@/lib/constants";

export default function Dashboard() {
  const { user, can, activeLoc } = useSession();
  const { data } = useApi<any>(`/api/reports/dashboard${user.role === "operator" && activeLoc ? `?location=${activeLoc._id}` : ""}`, { refreshInterval: 60000 });
  const hour = Number(new Intl.DateTimeFormat("en-IN", { hour: "numeric", hour12: false, timeZone: "Asia/Kolkata" }).format(new Date()));
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return (
    <div>
      <PageHeader title={`${greet}, ${user.name.split(" ")[0]}`} subtitle={`${fmtDate(new Date())} · ${user.role === "operator" ? activeLoc?.name : "All stores"}`}
        actions={<>
          {can("pos") && <Link href="/pos"><Button icon={<ScanBarcode className="h-4 w-4" />}>New bill</Button></Link>}
          {can("purchases.manage") && <Link href="/purchases/new"><Button variant="outline" icon={<Plus className="h-4 w-4" />}>Purchase</Button></Link>}
        </>} />
      {!data ? <Loading /> : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Today's sales" value={inr(data.today.sales)} hint={`${data.today.invoices} invoices · avg ${inr(data.today.avgBill)}`} icon={<IndianRupee className="h-5 w-5" />} />
            <Stat label="Month to date" value={inr(data.mtd.sales)} hint={`${data.mtd.invoices} invoices`} icon={<TrendingUp className="h-5 w-5" />} tone="gold" />
            <Stat label="GST today" value={inr(data.today.tax)} hint={`Discounts ${inr(data.today.discount)}`} icon={<Receipt className="h-5 w-5" />} tone="blue" />
            {data.payables ? <Stat label="Supplier dues" value={inr(data.payables.amount)} hint={`${data.payables.count} unpaid purchases`} icon={<ShoppingBag className="h-5 w-5" />} tone="green" />
              : <Stat label="Returns today" value={inr(data.today.returns.amount)} hint={`${data.today.returns.count} credit notes`} icon={<Undo2 className="h-5 w-5" />} tone="green" />}
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1.6fr_1fr]">
            <Card title="Sales – last 14 days">
              <BarChart data={data.trend.map((t: any) => ({ label: t.date.slice(8), sub: fmtDate(t.date), value: t.sales, extra: `${t.invoices} bills` }))} />
            </Card>
            <Card title="Today's collections">
              {data.today.byPayment.length ? (
                <ul className="space-y-2.5">
                  {data.today.byPayment.map((p: any) => (
                    <li key={p.mode} className="flex items-center justify-between text-sm"><span className="flex items-center gap-2"><Wallet className="h-4 w-4 text-ink-400" />{PAYMENT_LABEL[p.mode] || p.mode}</span><span className="font-semibold">{inr(p.amount)}</span></li>
                  ))}
                  <li className="flex items-center justify-between border-t border-cream-200 pt-2.5 text-sm"><span className="font-medium">Cash in hand</span><span className="font-semibold text-brand-800">{inr(data.today.cashInHand)}</span></li>
                </ul>
              ) : <Empty title="No sales yet today" />}
              {data.today.bySalesperson.length > 0 && (
                <div className="mt-5">
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-400">Top salespeople today</div>
                  {data.today.bySalesperson.slice(0, 4).map((s: any) => (
                    <div key={s.id + s.name} className="flex justify-between py-1 text-sm"><span>{s.name}</span><span className="text-ink-700">{inr(s.sales)}</span></div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
            <Card title="Recent invoices" className="xl:col-span-2" padded={false} actions={<Link href="/sales" className="text-sm text-brand-700 hover:underline">View all</Link>}>
              {data.recent.length ? (
                <ul className="divide-y divide-cream-200">
                  {data.recent.map((s: any) => (
                    <li key={s._id}><Link href={`/sales/${s._id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-cream-50 sm:px-5">
                      <div className="min-w-0"><div className="font-medium">{s.number}</div><div className="truncate text-xs text-ink-500">{s.customerSnapshot?.name} · {fmtDate(s.createdAt, true)} · {s.createdByName}</div></div>
                      <div className="shrink-0 text-right"><div className="font-semibold">{inr(s.totals?.grandTotal)}</div>{s.status === "cancelled" && <Badge tone="red">Cancelled</Badge>}</div>
                    </Link></li>
                  ))}
                </ul>
              ) : <Empty title="No invoices yet" />}
            </Card>
            <div className="space-y-5">
              <Card title={<span className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-600" />Low stock</span>} padded={false} actions={<Link href="/inventory?tab=low" className="text-sm text-brand-700 hover:underline">All</Link>}>
                {data.lowStock.length ? (
                  <ul className="divide-y divide-cream-200">
                    {data.lowStock.map((l: any, i: number) => (
                      <li key={i} className="flex items-center justify-between gap-2 px-5 py-2.5 text-sm"><span className="min-w-0"><span className="block truncate">{l.name}</span><span className="text-xs text-ink-500">{l.locationName}</span></span><Badge tone={l.qty <= 0 ? "red" : "amber"}>{l.qty} / {l.reorderLevel}</Badge></li>
                    ))}
                  </ul>
                ) : <p className="px-5 py-6 text-sm text-ink-500">All products are above their reorder level.</p>}
              </Card>
              <div className="grid grid-cols-2 gap-3">
                <Link href="/transfers" className="card p-4 hover:border-brand-200"><ArrowLeftRight className="mb-2 h-5 w-5 text-brand-600" /><div className="text-2xl font-semibold">{data.pendingTransfers}</div><div className="text-xs text-ink-500">Pending transfers</div></Link>
                <Link href="/returns" className="card p-4 hover:border-brand-200"><Undo2 className="mb-2 h-5 w-5 text-gold-600" /><div className="text-2xl font-semibold">{inr(data.openCreditNotes.amount)}</div><div className="text-xs text-ink-500">{data.openCreditNotes.count} open credit notes</div></Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
