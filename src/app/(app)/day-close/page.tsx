"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import { Moon, Mail, CheckCircle2, AlertTriangle } from "lucide-react";
import { Button, Card, Loading, PageHeader, Stat, useToast, DataTable } from "@/components/ui";
import { useSession } from "@/components/session";
import { api, useApi } from "@/lib/client";
import { fmtDate, inr } from "@/lib/format";
import { PAYMENT_LABEL } from "@/lib/constants";

export default function DayClosePage() {
  const { activeLoc, user } = useSession();
  const { data, mutate } = useApi<any>("/api/day-close");
  const { toast, confirm } = useToast();
  const [busy, setBusy] = useState(false);
  if (!data) return <Loading />;
  const s = data.summary;
  async function close() {
    if (!(await confirm({ title: "Close the day & e-mail summary?", text: "Your sales summary for today will be e-mailed to the administrator. You can continue billing afterwards if needed.", confirmText: "Close day" }))) return;
    setBusy(true);
    try {
      const r = await api("/api/day-close", { method: "POST" });
      r.emailed ? toast("Day closed — summary e-mailed to admin") : toast(`Day closed, but e-mail failed: ${r.emailError}`, "error");
      mutate();
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  }
  return (
    <div>
      <PageHeader title="Day Close" subtitle={`${user.name} · ${activeLoc?.name} · ${fmtDate(new Date())}`}
        actions={<Button size="lg" loading={busy} onClick={close} icon={<Moon className="h-4 w-4" />}>Close day &amp; e-mail admin</Button>} />
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="My sales today" value={inr(s.sales)} hint={`${s.invoices} invoices`} />
          <Stat label="Cash in hand" value={inr(s.cashInHand)} tone="gold" hint={s.expenses?.cash ? `Cash sales ${inr(s.cashSales)} − expenses ${inr(s.expenses.cash)}` : "Cash received minus change"} />
          <Stat label="Items sold" value={s.qty} tone="blue" />
          <Stat label="Returns" value={inr(s.returns.amount)} hint={`${s.returns.count} credit notes`} tone="green" />
        </div>
        <div className="grid gap-5 lg:grid-cols-2">
          <Card title="Collections by mode">
            {s.byPayment.length ? s.byPayment.map((p: any) => <div key={p.mode} className="flex justify-between py-1.5 text-sm"><span>{PAYMENT_LABEL[p.mode] || p.mode}</span><b>{inr(p.amount)}</b></div>) : <p className="text-sm text-ink-500">No collections yet.</p>}
            {s.expenses?.count > 0 && <>
              <div className="mt-2 border-t border-cream-200 pt-2 text-xs font-semibold uppercase tracking-wider text-ink-500">Expenses today</div>
              {s.expenses.byCategory.map((e: any) => <div key={e.category} className="flex justify-between py-1 text-sm"><span>{e.category}</span><span className="text-red-700">– {inr(e.amount)}</span></div>)}
              {s.expenses.pending > 0 && <p className="mt-1 text-xs text-amber-700">{inr(s.expenses.pending)} not yet cleared by the manager</p>}
            </>}
            <div className="mt-2 flex justify-between border-t border-cream-200 pt-2 text-sm font-semibold"><span>Cash in hand</span><span>{inr(s.cashInHand)}</span></div>
          </Card>
          <Card title="Salesmen / Sales girls" padded={false}>
            <DataTable rows={s.bySalesperson} rowKey={(r: any) => r.id + r.name} columns={[
              { key: "n", header: "Name", cell: (r: any) => r.name }, { key: "i", header: "Bills", cell: (r: any) => r.invoices },
              { key: "q", header: "Qty", cell: (r: any) => r.qty }, { key: "s", header: "Sales", className: "text-right", cell: (r: any) => inr(r.sales) },
            ]} />
          </Card>
        </div>
        {data.closes.length > 0 && (
          <Card title="Closings today">
            {data.closes.map((c: any) => (
              <div key={c._id} className="flex items-center justify-between py-1.5 text-sm">
                <span>{fmtDate(c.createdAt, true)} · {inr(c.summary?.sales)}</span>
                {c.emailed ? <span className="flex items-center gap-1 text-emerald-700"><CheckCircle2 className="h-4 w-4" />E-mailed</span> : <span className="flex items-center gap-1 text-red-700"><AlertTriangle className="h-4 w-4" />{c.emailError}</span>}
              </div>
            ))}
          </Card>
        )}
        <p className="flex items-center gap-2 text-xs text-ink-500"><Mail className="h-4 w-4" />The summary is sent when you close the day — not on logout. A full all-store summary is also e-mailed to the admin automatically every night.</p>
      </div>
    </div>
  );
}
