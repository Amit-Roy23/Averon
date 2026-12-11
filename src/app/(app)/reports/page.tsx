"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import { Download } from "lucide-react";
import { Button, Card, DataTable, Input, Loading, PageHeader, Select, Stat } from "@/components/ui";
import { useSession } from "@/components/session";
import { useApi, qs, downloadCsv } from "@/lib/client";
import { inr, ymd } from "@/lib/format";
import { PAYMENT_LABEL } from "@/lib/constants";

const presets = () => {
  const t = new Date();
  const d = (n: number) => ymd(new Date(t.getTime() - n * 86400000));
  return [
    { label: "Today", from: ymd(), to: ymd() }, { label: "Yesterday", from: d(1), to: d(1) }, { label: "Last 7 days", from: d(6), to: ymd() },
    { label: "This month", from: ymd().slice(0, 8) + "01", to: ymd() }, { label: "Last 30 days", from: d(29), to: ymd() },
  ];
};

export default function ReportsPage() {
  const { stores, user } = useSession();
  const [from, setFrom] = useState(ymd().slice(0, 8) + "01");
  const [to, setTo] = useState(ymd());
  const [loc, setLoc] = useState("");
  const { data } = useApi<any>(`/api/reports/summary${qs({ from, to, location: loc })}`);
  const s = data?.summary;
  return (
    <div>
      <PageHeader title="Reports" subtitle="Sales, collections, operator & salesperson performance" />
      <Card className="mb-4">
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex flex-wrap gap-1.5">{presets().map((p) => <Button key={p.label} size="sm" variant={from === p.from && to === p.to ? "secondary" : "ghost"} onClick={() => { setFrom(p.from); setTo(p.to); }}>{p.label}</Button>)}</div>
          <div className="flex flex-1 flex-wrap justify-end gap-2">
            <Input type="date" className="w-auto" value={from} onChange={(e) => setFrom(e.target.value)} />
            <Input type="date" className="w-auto" value={to} onChange={(e) => setTo(e.target.value)} />
            {user.role !== "operator" && <Select className="w-auto" value={loc} onChange={(e) => setLoc(e.target.value)}><option value="">All stores</option>{stores.map((x) => <option key={x._id} value={x._id}>{x.name}</option>)}</Select>}
          </div>
        </div>
      </Card>
      {!s ? <Loading /> : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Net sales" value={inr(s.sales)} hint={`${s.invoices} invoices · ${s.qty} pcs`} />
            <Stat label="Average bill" value={inr(s.avgBill)} tone="gold" hint={`B2B ${inr(s.b2b)}`} />
            <Stat label="GST collected" value={inr(s.tax)} tone="blue" hint={`CGST ${inr(s.cgst)} · SGST ${inr(s.sgst)} · IGST ${inr(s.igst)}`} />
            <Stat label="Discounts given" value={inr(s.discount)} tone="green" hint={`Returns ${inr(s.returns.amount)} (${s.returns.count})`} />
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <Card title="Collections by mode" padded={false}>
              <DataTable rows={s.byPayment} rowKey={(r: any) => r.mode} columns={[{ key: "m", header: "Mode", cell: (r: any) => PAYMENT_LABEL[r.mode] || r.mode }, { key: "a", header: "Amount", className: "text-right", cell: (r: any) => inr(r.amount) }]} />
              <div className="flex justify-between border-t border-cream-200 px-4 py-3 text-sm font-semibold"><span>Cash in hand (after change)</span><span>{inr(s.cashInHand)}</span></div>
            </Card>
            <Card title="Store-wise" padded={false}>
              <DataTable rows={s.byLocation} rowKey={(r: any) => r.id} columns={[{ key: "n", header: "Store", cell: (r: any) => r.name }, { key: "i", header: "Invoices", className: "text-right", cell: (r: any) => r.invoices }, { key: "s", header: "Sales", className: "text-right", cell: (r: any) => inr(r.sales) }]} />
            </Card>
            <Card title="Billing operators" padded={false} actions={<Button size="sm" variant="ghost" icon={<Download className="h-4 w-4" />} onClick={() => downloadCsv(`operators-${from}-${to}.csv`, [["Operator", "Invoices", "Qty", "Sales"], ...s.byOperator.map((o: any) => [o.name, o.invoices, o.qty, o.sales])])}>CSV</Button>}>
              <DataTable rows={s.byOperator} rowKey={(r: any) => r.id} columns={[{ key: "n", header: "Operator", cell: (r: any) => r.name }, { key: "i", header: "Bills", className: "text-right", cell: (r: any) => r.invoices }, { key: "q", header: "Qty", className: "text-right", cell: (r: any) => r.qty }, { key: "s", header: "Sales", className: "text-right", cell: (r: any) => inr(r.sales) }]} />
            </Card>
            <Card title="Salesmen / Sales girls" padded={false} actions={<Button size="sm" variant="ghost" icon={<Download className="h-4 w-4" />} onClick={() => downloadCsv(`salespeople-${from}-${to}.csv`, [["Name", "Invoices", "Qty", "Sales"], ...s.bySalesperson.map((o: any) => [o.name, o.invoices, o.qty, o.sales])])}>CSV</Button>}>
              <DataTable rows={s.bySalesperson} rowKey={(r: any) => r.id + r.name} columns={[{ key: "n", header: "Name", cell: (r: any) => r.name }, { key: "i", header: "Bills", className: "text-right", cell: (r: any) => r.invoices }, { key: "q", header: "Qty", className: "text-right", cell: (r: any) => r.qty }, { key: "s", header: "Sales", className: "text-right", cell: (r: any) => inr(r.sales) }]} />
            </Card>
            <Card title="Top items" padded={false} className="lg:col-span-2">
              <DataTable rows={s.topItems} rowKey={(r: any) => r.name} columns={[{ key: "n", header: "Item", cell: (r: any) => r.name }, { key: "q", header: "Qty", className: "text-right", cell: (r: any) => r.qty }, { key: "s", header: "Sales", className: "text-right", cell: (r: any) => inr(r.sales) }]} />
            </Card>
          </div>
          {s.purchases && <p className="text-sm text-ink-500">Purchases in this period: <b>{s.purchases.count}</b> worth <b>{inr(s.purchases.amount)}</b>. Cancelled invoices: <b>{s.cancelled}</b>.</p>}
        </div>
      )}
    </div>
  );
}
