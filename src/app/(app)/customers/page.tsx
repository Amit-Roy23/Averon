"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import Link from "next/link";
import { Plus, Users } from "lucide-react";
import { Badge, Button, Card, DataTable, Empty, Field, Input, Loading, Modal, PageHeader, SearchInput, Select, Textarea, useDebounced, useToast } from "@/components/ui";
import { useSession } from "@/components/session";
import { api, useApi } from "@/lib/client";
import { fmtDate, inr } from "@/lib/format";
import { STATES } from "@/lib/states";

export default function CustomersPage() {
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const { data, mutate } = useApi<any>(`/api/customers?q=${encodeURIComponent(dq)}`);
  const [edit, setEdit] = useState<any>(null);
  return (
    <div>
      <PageHeader title="Customers" subtitle="Retail & wholesale (B2B) customers with special discounts" actions={<Button icon={<Plus className="h-4 w-4" />} onClick={() => setEdit({ type: "b2c" })}>Add customer</Button>} />
      <Card padded={false}>
        <div className="border-b border-cream-200 p-3"><SearchInput value={q} onChange={setQ} placeholder="Name, mobile, business or GSTIN" /></div>
        {!data ? <Loading /> : (
          <DataTable rows={data.customers} rowKey={(r: any) => r._id} onRowClick={setEdit} empty={<Empty icon={<Users className="h-7 w-7" />} title="No customers" />}
            columns={[
              { key: "n", header: "Customer", cell: (r: any) => <div><div className="font-medium">{r.name}</div><div className="text-xs text-ink-500">{r.businessName}</div></div> },
              { key: "p", header: "Mobile", cell: (r: any) => r.phone },
              { key: "t", header: "Type", cell: (r: any) => <Badge tone={r.type === "b2b" ? "blue" : "gray"}>{r.type.toUpperCase()}</Badge> },
              { key: "g", header: "GSTIN", cell: (r: any) => r.gstin },
              { key: "d", header: "Discount", cell: (r: any) => (r.discountPct ? <Badge tone="green">{r.discountPct}%</Badge> : "—") },
            ]}
            mobile={(r: any) => <div className="flex justify-between"><div><div className="font-medium">{r.name}</div><div className="text-xs text-ink-500">{r.phone}</div></div>{r.discountPct ? <Badge tone="green">{r.discountPct}%</Badge> : <Badge tone={r.type === "b2b" ? "blue" : "gray"}>{r.type.toUpperCase()}</Badge>}</div>} />
        )}
      </Card>
      {edit && <CustomerModal value={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); mutate(); }} />}
    </div>
  );
}

function CustomerModal({ value, onClose, onSaved }: any) {
  const { user } = useSession();
  const [c, setC] = useState<any>(value);
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  const { data: hist } = useApi<any>(value._id ? `/api/customers/${value._id}` : null);
  const set = (k: string) => (e: any) => setC({ ...c, [k]: e.target.value });
  async function save() {
    setBusy(true);
    try { if (c._id) await api(`/api/customers/${c._id}`, { method: "PUT", body: c }); else await api("/api/customers", { body: c }); toast("Saved"); onSaved(); }
    catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  }
  return (
    <Modal open onClose={onClose} title={c._id ? c.name : "New customer"} size="lg" footer={<><Button variant="ghost" onClick={onClose}>Close</Button><Button loading={busy} onClick={save}>Save</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" required><Input value={c.name || ""} onChange={set("name")} /></Field>
        <Field label="Mobile" required><Input inputMode="tel" value={c.phone || ""} onChange={set("phone")} /></Field>
        <Field label="Email"><Input value={c.email || ""} onChange={set("email")} /></Field>
        <Field label="Special discount %" hint={user.role !== "admin" ? "Admin only. Managers: create a customer-specific discount in Offers & Discounts (needs admin approval)" : "Applied automatically at billing"}><Input inputMode="decimal" disabled={user.role !== "admin"} value={c.discountPct ?? ""} onChange={set("discountPct")} /></Field>
        <Field label="Business name (B2B)"><Input value={c.businessName || ""} onChange={set("businessName")} /></Field>
        <Field label="GSTIN (B2B)"><Input className="uppercase" value={c.gstin || ""} onChange={(e) => setC({ ...c, gstin: e.target.value.toUpperCase() })} /></Field>
        <Field label="State"><Select value={c.stateCode || ""} onChange={set("stateCode")}><option value="">—</option>{STATES.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}</Select></Field>
        <Field label="Address"><Input value={c.address || ""} onChange={set("address")} /></Field>
        <Field label="Notes" className="sm:col-span-2"><Textarea value={c.notes || ""} onChange={set("notes")} /></Field>
      </div>
      {hist && (
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div><h4 className="mb-2 text-sm font-semibold">Recent invoices</h4>
            {hist.sales.length ? hist.sales.slice(0, 8).map((s: any) => <Link key={s._id} href={`/sales/${s._id}`} className="flex justify-between py-1 text-sm hover:text-brand-700"><span>{s.number}<span className="ml-2 text-xs text-ink-400">{fmtDate(s.createdAt)}</span></span><span>{inr(s.totals?.grandTotal)}</span></Link>) : <p className="text-sm text-ink-500">None</p>}</div>
          <div><h4 className="mb-2 text-sm font-semibold">Credit notes</h4>
            {hist.creditNotes.length ? hist.creditNotes.map((s: any) => <Link key={s._id} href={`/returns/${s._id}`} className="flex justify-between py-1 text-sm hover:text-brand-700"><span>{s.number}</span><span>{inr(s.balance)} <Badge tone={s.status === "active" ? "green" : "gray"}>{s.status}</Badge></span></Link>) : <p className="text-sm text-ink-500">None</p>}</div>
        </div>
      )}
    </Modal>
  );
}
