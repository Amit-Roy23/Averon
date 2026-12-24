"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import { Plus, TicketPercent, Trash2 } from "lucide-react";
import { Badge, Button, Card, DataTable, Empty, Field, Input, Loading, Modal, Select, Toggle, useToast } from "@/components/ui";
import { Decide, OfferStatus } from "./shared";
import { useSession } from "@/components/session";
import { api, useApi } from "@/lib/client";
import { fmtDate, inr } from "@/lib/format";

export function PromoPanel({ onChange }: { onChange?: () => void }) {
  const { data, mutate: m } = useApi<any>("/api/promos");
  const mutate = () => { m(); onChange?.(); };
  const [edit, setEdit] = useState<any>(null);
  const { settings } = useSession();
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-ink-500">Customer discounts &amp; promo codes: {settings?.discountMode === "either" ? "only the better one applies" : "both can apply together"} (change in Settings)</p>
        <Button icon={<Plus className="h-4 w-4" />} onClick={() => setEdit({ code: "", type: "percent", value: "", minAmount: "", maxDiscount: "", usageLimit: "", active: true, locations: [] })}>New promo</Button>
      </div>
      <Card padded={false}>
        {!data ? <Loading /> : (
          <DataTable rows={data.promos} rowKey={(r: any) => r._id} onRowClick={(r: any) => setEdit({ ...r, locations: r.locations.map((l: any) => l._id), validFrom: r.validFrom?.slice(0, 10) || "", validTo: r.validTo?.slice(0, 10) || "" })}
            empty={<Empty icon={<TicketPercent className="h-7 w-7" />} title="No promo codes" />}
            columns={[
              { key: "c", header: "Code", cell: (r: any) => <div><div className="font-mono font-semibold">{r.code}</div><div className="text-xs text-ink-500">{r.description}</div></div> },
              { key: "v", header: "Discount", cell: (r: any) => (r.type === "percent" ? `${r.value}%` : inr(r.value)) + (r.maxDiscount ? ` (max ${inr(r.maxDiscount)})` : "") },
              { key: "m", header: "Min bill", cell: (r: any) => (r.minAmount ? inr(r.minAmount) : "—") },
              { key: "d", header: "Validity", cell: (r: any) => <span className="text-xs">{r.validFrom ? fmtDate(r.validFrom) : "Any"} – {r.validTo ? fmtDate(r.validTo) : "No expiry"}</span> },
              { key: "u", header: "Used", cell: (r: any) => `${r.usedCount}${r.usageLimit ? ` / ${r.usageLimit}` : ""}` },
              { key: "s", header: "Status", cell: (r: any) => <div className="flex flex-col gap-1"><OfferStatus r={r} />{!r.active && <Badge tone="gray">Switched off</Badge>}</div> },
              { key: "a", header: "", cell: (r: any) => <Decide kind="promo" r={r} onDone={mutate} /> },
            ]}
            mobile={(r: any) => <div className="space-y-2"><div className="flex justify-between"><div><div className="font-mono font-semibold">{r.code}</div><div className="text-xs text-ink-500">{r.type === "percent" ? `${r.value}%` : inr(r.value)} · used {r.usedCount}</div></div><OfferStatus r={r} /></div><Decide kind="promo" r={r} onDone={mutate} /></div>} />
        )}
      </Card>
      {edit && <PromoModal value={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); mutate(); }} />}
    </div>
  );
}

function PromoModal({ value, onClose, onSaved }: any) {
  const { stores, user } = useSession();
  const [p, setP] = useState<any>(value);
  const { toast, confirm } = useToast();
  const set = (k: string) => (e: any) => setP({ ...p, [k]: e.target.value });
  async function save() {
    try {
      const body = { ...p, code: p.code.toUpperCase(), value: Number(p.value), minAmount: Number(p.minAmount) || 0, maxDiscount: Number(p.maxDiscount) || 0, usageLimit: Number(p.usageLimit) || 0 };
      if (p._id) await api(`/api/promos/${p._id}`, { method: "PUT", body }); else await api("/api/promos", { body });
      toast(user.role === "admin" ? "Saved and approved" : "Saved – sent to the admin for approval"); onSaved();
    } catch (e) { toast((e as Error).message, "error"); }
  }
  async function del() {
    if (!(await confirm({ title: `Delete ${p.code}?`, danger: true }))) return;
    try { await api(`/api/promos/${p._id}`, { method: "DELETE" }); onSaved(); } catch (e) { toast((e as Error).message, "error"); }
  }
  return (
    <Modal open onClose={onClose} title={p._id ? `Edit ${p.code}` : "New promo code"} footer={<>{p._id && <Button variant="ghost" className="mr-auto" icon={<Trash2 className="h-4 w-4" />} onClick={del}>Delete</Button>}<Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={save}>Save</Button></>}>
      {user.role !== "admin" && <p className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">The code works at billing only after the administrator approves it. Any change sends it back for approval.</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Code" required><Input className="font-mono uppercase" value={p.code} onChange={set("code")} placeholder="DIWALI10" /></Field>
        <Field label="Description"><Input value={p.description || ""} onChange={set("description")} /></Field>
        <Field label="Type"><Select value={p.type} onChange={set("type")}><option value="percent">Percentage</option><option value="flat">Flat amount</option></Select></Field>
        <Field label={p.type === "percent" ? "Discount %" : "Discount ₹"} required><Input inputMode="decimal" value={p.value} onChange={set("value")} /></Field>
        <Field label="Minimum bill ₹"><Input inputMode="decimal" value={p.minAmount} onChange={set("minAmount")} /></Field>
        <Field label="Max discount ₹" hint="0 = no cap"><Input inputMode="decimal" value={p.maxDiscount} onChange={set("maxDiscount")} /></Field>
        <Field label="Valid from"><Input type="date" value={p.validFrom || ""} onChange={set("validFrom")} /></Field>
        <Field label="Valid to"><Input type="date" value={p.validTo || ""} onChange={set("validTo")} /></Field>
        <Field label="Usage limit" hint="0 = unlimited"><Input inputMode="numeric" value={p.usageLimit} onChange={set("usageLimit")} /></Field>
        <div className="flex items-end pb-2"><Toggle checked={p.active} onChange={(v) => setP({ ...p, active: v })} label="Active" /></div>
        <div className="sm:col-span-2">
          <span className="label">Valid at stores (none selected = all stores)</span>
          <div className="flex flex-wrap gap-2">{stores.map((s) => {
            const on = p.locations.includes(s._id);
            return <button key={s._id} type="button" onClick={() => setP({ ...p, locations: on ? p.locations.filter((x: string) => x !== s._id) : [...p.locations, s._id] })} className={`rounded-full border px-3 py-1.5 text-sm ${on ? "border-brand-600 bg-brand-50 text-brand-800" : "border-cream-300"}`}>{s.name}</button>;
          })}</div>
        </div>
      </div>
    </Modal>
  );
}
