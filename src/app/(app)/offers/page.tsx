"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { BadgePercent, Gift, Plus, ShieldAlert, TicketPercent, Trash2 } from "lucide-react";
import { Badge, Button, Card, DataTable, Empty, Field, Input, Loading, Modal, PageHeader, Segmented, Select, Textarea, useToast } from "@/components/ui";
import { useSession } from "@/components/session";
import { api, useApi } from "@/lib/client";
import { fmtDate, inr, ymd } from "@/lib/format";
import { Decide, OfferStatus, ScopeEditor, SearchPicker, StorePicker, scopeText, type Chip } from "@/components/offers/shared";
import { PromoPanel } from "@/components/offers/PromoPanel";

type Tab = "discount" | "gift" | "promo";

function OffersInner() {
  const sp = useSearchParams();
  const router = useRouter();
  const tab = (sp.get("tab") as Tab) || "discount";
  const { can } = useSession();
  const { data: pend, mutate: mutPend } = useApi<any>("/api/offers/pending", { refreshInterval: 30000 });
  const admin = can("offers.approve");
  const setTab = (t: Tab) => router.replace(`/offers?tab=${t}`);
  const count = (k: Tab) => (pend?.[k] ? ` (${pend[k]})` : "");
  return (
    <div>
      <PageHeader title="Offers & Discounts" subtitle="Managers set discounts, gift offers and promo codes. They work only after the administrator approves them." />
      {pend?.total > 0 && (
        <div className="mb-4 flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <ShieldAlert className="h-5 w-5 shrink-0" />
          <span>{admin ? <><b>{pend.total}</b> waiting for your approval</> : <><b>{pend.total}</b> waiting for admin approval. They do not apply on bills until approved.</>}</span>
        </div>
      )}
      <Segmented className="mb-4 w-full sm:w-auto" value={tab} onChange={setTab} options={[
        { value: "discount", label: <span className="inline-flex items-center gap-1.5"><BadgePercent className="h-4 w-4" />Discounts{count("discount")}</span> },
        { value: "gift", label: <span className="inline-flex items-center gap-1.5"><Gift className="h-4 w-4" />Gift offers{count("gift")}</span> },
        { value: "promo", label: <span className="inline-flex items-center gap-1.5"><TicketPercent className="h-4 w-4" />Promo codes{count("promo")}</span> },
      ]} />
      {tab === "discount" && <DiscountPanel onChange={mutPend} />}
      {tab === "gift" && <GiftPanel onChange={mutPend} />}
      {tab === "promo" && <PromoPanel onChange={mutPend} />}
    </div>
  );
}

export default function OffersPage() { return <Suspense fallback={<Loading />}><OffersInner /></Suspense>; }

const today = () => ymd();
const in30 = () => ymd(new Date(Date.now() + 30 * 86400000));
const discountText = (r: any) => (r.type === "percent" ? `${r.value}% off` : r.type === "flat" ? `${inr(r.value)} off per piece` : `Buy ${r.buyQty} get ${r.getQty} free (lowest value)`);

/* ---------------- Discounts ---------------- */
function DiscountPanel({ onChange }: { onChange: () => void }) {
  const { data, mutate } = useApi<any>("/api/discounts");
  const [edit, setEdit] = useState<any>(null);
  const refresh = () => { mutate(); onChange(); };
  const open = (r: any) => setEdit({
    ...r, validFrom: r.validFrom?.slice(0, 10), validTo: r.validTo?.slice(0, 10), locations: (r.locations || []).map((l: any) => l._id),
    categories: (r.categories || []).map((c: any) => c._id), productChips: (r.products || []).map((p: any) => ({ _id: p._id, label: p.name })),
    customerChips: (r.customers || []).map((c: any) => ({ _id: c._id, label: `${c.name} · ${c.phone}` })),
  });
  return (
    <>
      <div className="mb-3 flex justify-end"><Button icon={<Plus className="h-4 w-4" />} onClick={() => setEdit({ name: "", type: "percent", value: "", buyQty: "2", getQty: "1", scope: "all", brands: [], categories: [], productChips: [], customerChips: [], locations: [], validFrom: today(), validTo: in30(), description: "" })}>New discount</Button></div>
      <Card padded={false}>
        {!data ? <Loading /> : (
          <DataTable rows={data.discounts} rowKey={(r: any) => r._id} onRowClick={open}
            empty={<Empty icon={<BadgePercent className="h-7 w-7" />} title="No discounts yet" text="Item-wise, brand-wise, category-wise or customer-specific discounts for a set period." />}
            columns={[
              { key: "n", header: "Discount", cell: (r: any) => <div><div className="font-medium">{r.name}</div><div className="text-xs text-brand-700">{discountText(r)}</div></div> },
              { key: "s", header: "Applies to", cell: (r: any) => <div className="max-w-xs text-xs"><div className="truncate">{scopeText(r)}</div>{r.customers?.length > 0 && <div className="truncate text-sky-700">Only for: {r.customers.map((c: any) => c.name).join(", ")}</div>}{r.locations?.length > 0 && <div className="truncate text-ink-500">Stores: {r.locations.map((l: any) => l.name).join(", ")}</div>}</div> },
              { key: "p", header: "Period", cell: (r: any) => <span className="whitespace-nowrap text-xs">{fmtDate(r.validFrom)} – {fmtDate(r.validTo)}</span> },
              { key: "b", header: "Set by", cell: (r: any) => <span className="text-xs">{r.createdByName}{r.approvedByName && <span className="block text-ink-500">✓ {r.approvedByName}</span>}</span> },
              { key: "st", header: "Status", cell: (r: any) => <OfferStatus r={r} /> },
              { key: "a", header: "", cell: (r: any) => <Decide kind="discount" r={r} onDone={refresh} /> },
            ]}
            mobile={(r: any) => (
              <div className="space-y-2">
                <div className="flex justify-between gap-2"><div className="min-w-0"><div className="font-medium">{r.name}</div><div className="text-xs text-brand-700">{discountText(r)}</div><div className="truncate text-xs text-ink-500">{scopeText(r)} · {fmtDate(r.validFrom)} – {fmtDate(r.validTo)}</div></div><OfferStatus r={r} /></div>
                <Decide kind="discount" r={r} onDone={refresh} />
              </div>
            )} />
        )}
      </Card>
      {edit && <DiscountForm value={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); refresh(); }} />}
    </>
  );
}

function DiscountForm({ value, onClose, onSaved }: { value: any; onClose: () => void; onSaved: () => void }) {
  const { user } = useSession();
  const { toast, confirm } = useToast();
  const [d, setD] = useState<any>(value);
  const [busy, setBusy] = useState(false);
  const set = (patch: any) => setD((x: any) => ({ ...x, ...patch }));
  async function save() {
    setBusy(true);
    try {
      const body = { ...d, products: (d.productChips || []).map((c: Chip) => c._id), customers: (d.customerChips || []).map((c: Chip) => c._id) };
      if (d._id) await api(`/api/discounts/${d._id}`, { method: "PUT", body }); else await api("/api/discounts", { body });
      toast(user.role === "admin" ? "Saved and approved" : "Saved – sent to the admin for approval"); onSaved();
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  }
  async function del() {
    if (!(await confirm({ title: `Delete “${d.name}”?`, danger: true, confirmText: "Delete" }))) return;
    try { await api(`/api/discounts/${d._id}`, { method: "DELETE" }); onSaved(); } catch (e) { toast((e as Error).message, "error"); }
  }
  return (
    <Modal open onClose={onClose} size="lg" title={d._id ? `Edit discount` : "New discount"}
      footer={<>{d._id && <Button variant="ghost" className="mr-auto" icon={<Trash2 className="h-4 w-4" />} onClick={del}>Delete</Button>}<Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>{user.role === "admin" ? "Save & approve" : "Send for approval"}</Button></>}>
      <div className="space-y-4">
        {user.role !== "admin" && <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">This discount will apply on bills only after the administrator approves it. Any change sends it back for approval.</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" required><Input value={d.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Puja Sale 10%" /></Field>
          <Field label="Discount type">
            <Select value={d.type} onChange={(e) => set({ type: e.target.value })}>
              <option value="percent">Percentage off</option><option value="flat">Flat ₹ off per piece</option><option value="buy_get">Buy N, get M free (lowest value free)</option>
            </Select>
          </Field>
          {d.type !== "buy_get" ? (
            <Field label={d.type === "percent" ? "Discount %" : "₹ off per piece"} required><Input inputMode="decimal" value={d.value} onChange={(e) => set({ value: e.target.value })} /></Field>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:col-span-1">
              <Field label="Buy (qty)"><Input inputMode="numeric" value={d.buyQty} onChange={(e) => set({ buyQty: e.target.value.replace(/\D/g, "") })} /></Field>
              <Field label="Get free (qty)"><Input inputMode="numeric" value={d.getQty} onChange={(e) => set({ getQty: e.target.value.replace(/\D/g, "") })} /></Field>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="From" required><Input type="date" value={d.validFrom} onChange={(e) => set({ validFrom: e.target.value })} /></Field>
            <Field label="To" required><Input type="date" value={d.validTo} min={d.validFrom} onChange={(e) => set({ validTo: e.target.value })} /></Field>
          </div>
        </div>
        {d.type === "buy_get" && <p className="text-xs text-ink-500">Example: Buy 2 get 1 free → in every 3 matching pieces the lowest-priced one is free. Pieces that already have another discount are not counted.</p>}
        <Field label="Applies to"><ScopeEditor v={d} set={set} /></Field>
        <Field label="Customer-specific (optional)" hint="Leave empty for all customers. With customers chosen, the discount applies only to their bills.">
          <SearchPicker source="customers" value={d.customerChips || []} onChange={(c) => set({ customerChips: c })} placeholder="Search customer by name or mobile" />
        </Field>
        <Field label="Stores (none selected = all stores)"><StorePicker value={d.locations || []} onChange={(l) => set({ locations: l })} /></Field>
        <Field label="Note"><Textarea rows={2} value={d.description || ""} onChange={(e) => set({ description: e.target.value })} /></Field>
        <p className="text-xs text-ink-500">When several discounts match an item, the customer gets the single best one (it never stacks with the item&apos;s own discount %). Gift items and shopping bags are never discounted.</p>
        {d.history?.length > 0 && <div className="rounded-xl bg-cream-100 p-3 text-xs text-ink-600">{d.history.slice(-5).map((h: any, i: number) => <div key={i}>{fmtDate(h.at, true)} · {h.userName}: {h.action}{h.note ? ` – ${h.note}` : ""}</div>)}</div>}
      </div>
    </Modal>
  );
}

/* ---------------- Gift offers ---------------- */
function GiftPanel({ onChange }: { onChange: () => void }) {
  const { data, mutate } = useApi<any>("/api/gift-offers");
  const [edit, setEdit] = useState<any>(null);
  const refresh = () => { mutate(); onChange(); };
  const rw = data?.rewards || {};
  const rewardName = (id: string) => rw[id]?.label || "Gift";
  const open = (r: any) => setEdit({
    ...r, validFrom: r.validFrom?.slice(0, 10), validTo: r.validTo?.slice(0, 10), locations: (r.locations || []).map((l: any) => l._id),
    categories: (r.categories || []).map((c: any) => c._id), productChips: (r.products || []).map((p: any) => ({ _id: p._id, label: p.name })),
    slabs: r.slabs.map((s: any) => ({ minValue: String(s.minValue), qty: String(s.qty), chips: s.rewards.map((id: string) => ({ _id: id, label: rewardName(id) })) })),
  });
  return (
    <>
      <div className="mb-3 flex justify-end"><Button icon={<Plus className="h-4 w-4" />} onClick={() => setEdit({ name: "", scope: "all", brands: [], categories: [], productChips: [], locations: [], validFrom: today(), validTo: in30(), slabs: [{ minValue: "", qty: "1", chips: [] }], description: "" })}>New gift offer</Button></div>
      <Card padded={false}>
        {!data ? <Loading /> : (
          <DataTable rows={data.offers} rowKey={(r: any) => r._id} onRowClick={open}
            empty={<Empty icon={<Gift className="h-7 w-7" />} title="No gift offers yet" text="e.g. Umbrella on ₹3,500 of Brand shopping. Discounted items never count towards the value." />}
            columns={[
              { key: "n", header: "Gift offer", cell: (r: any) => <div><div className="font-medium">{r.name}</div><div className="text-xs text-ink-500">{scopeText(r)}</div></div> },
              { key: "s", header: "Slabs", cell: (r: any) => <ul className="text-xs">{r.slabs.map((s: any, i: number) => <li key={i}>≥ <b>{inr(s.minValue)}</b> → {s.qty} × {s.rewards.map(rewardName).join(" / ")}</li>)}</ul> },
              { key: "p", header: "Period", cell: (r: any) => <span className="whitespace-nowrap text-xs">{fmtDate(r.validFrom)} – {fmtDate(r.validTo)}</span> },
              { key: "b", header: "Set by", cell: (r: any) => <span className="text-xs">{r.createdByName}{r.approvedByName && <span className="block text-ink-500">✓ {r.approvedByName}</span>}</span> },
              { key: "st", header: "Status", cell: (r: any) => <OfferStatus r={r} /> },
              { key: "a", header: "", cell: (r: any) => <Decide kind="gift" r={r} onDone={refresh} /> },
            ]}
            mobile={(r: any) => (
              <div className="space-y-2">
                <div className="flex justify-between gap-2"><div className="min-w-0"><div className="font-medium">{r.name}</div>{r.slabs.map((s: any, i: number) => <div key={i} className="text-xs">≥ {inr(s.minValue)} → {s.qty} × {s.rewards.map(rewardName).join(" / ")}</div>)}<div className="text-xs text-ink-500">{fmtDate(r.validFrom)} – {fmtDate(r.validTo)}</div></div><OfferStatus r={r} /></div>
                <Decide kind="gift" r={r} onDone={refresh} />
              </div>
            )} />
        )}
      </Card>
      {edit && <GiftForm value={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); refresh(); }} />}
    </>
  );
}

function GiftForm({ value, onClose, onSaved }: { value: any; onClose: () => void; onSaved: () => void }) {
  const { user } = useSession();
  const { toast, confirm } = useToast();
  const [d, setD] = useState<any>(value);
  const [busy, setBusy] = useState(false);
  const set = (patch: any) => setD((x: any) => ({ ...x, ...patch }));
  const setSlab = (i: number, patch: any) => set({ slabs: d.slabs.map((s: any, j: number) => (j === i ? { ...s, ...patch } : s)) });
  async function save() {
    setBusy(true);
    try {
      const body = { ...d, products: (d.productChips || []).map((c: Chip) => c._id), slabs: d.slabs.map((s: any) => ({ minValue: s.minValue, qty: s.qty, rewards: s.chips.map((c: Chip) => c._id) })) };
      if (d._id) await api(`/api/gift-offers/${d._id}`, { method: "PUT", body }); else await api("/api/gift-offers", { body });
      toast(user.role === "admin" ? "Saved and approved" : "Saved – sent to the admin for approval"); onSaved();
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  }
  async function del() {
    if (!(await confirm({ title: `Delete “${d.name}”?`, danger: true, confirmText: "Delete" }))) return;
    try { await api(`/api/gift-offers/${d._id}`, { method: "DELETE" }); onSaved(); } catch (e) { toast((e as Error).message, "error"); }
  }
  return (
    <Modal open onClose={onClose} size="lg" title={d._id ? "Edit gift offer" : "New gift offer"}
      footer={<>{d._id && <Button variant="ghost" className="mr-auto" icon={<Trash2 className="h-4 w-4" />} onClick={del}>Delete</Button>}<Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>{user.role === "admin" ? "Save & approve" : "Send for approval"}</Button></>}>
      <div className="space-y-4">
        {user.role !== "admin" && <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">This gift offer applies only after the administrator approves it.</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" required><Input value={d.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Monsoon umbrella offer" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="From" required><Input type="date" value={d.validFrom} onChange={(e) => set({ validFrom: e.target.value })} /></Field>
            <Field label="To" required><Input type="date" value={d.validTo} min={d.validFrom} onChange={(e) => set({ validTo: e.target.value })} /></Field>
          </div>
        </div>
        <Field label="Shopping that counts" hint="Only items without any discount count towards the bill value."><ScopeEditor v={d} set={set} /></Field>
        <div>
          <div className="label">Slabs: bill value → gift</div>
          <div className="space-y-2">
            {d.slabs.map((s: any, i: number) => (
              <div key={i} className="rounded-2xl border border-cream-300 bg-cream-50/60 p-3">
                <div className="mb-2 grid grid-cols-[1fr_90px_auto] items-end gap-2">
                  <Field label="Minimum value ₹"><Input inputMode="decimal" value={s.minValue} onChange={(e) => setSlab(i, { minValue: e.target.value })} placeholder="3500" /></Field>
                  <Field label="Gift qty"><Input inputMode="numeric" value={s.qty} onChange={(e) => setSlab(i, { qty: e.target.value.replace(/\D/g, "") })} /></Field>
                  {d.slabs.length > 1 && <Button variant="ghost" size="icon" onClick={() => set({ slabs: d.slabs.filter((_: any, j: number) => j !== i) })} aria-label="Remove slab"><Trash2 className="h-4 w-4" /></Button>}
                </div>
                <SearchPicker source="gifts" value={s.chips} onChange={(c) => setSlab(i, { chips: c })} placeholder="Search gift item (choose one or more options)" />
              </div>
            ))}
          </div>
          <Button size="sm" variant="outline" className="mt-2" icon={<Plus className="h-4 w-4" />} onClick={() => set({ slabs: [...d.slabs, { minValue: "", qty: "1", chips: [] }] })}>Add slab</Button>
          <p className="mt-2 text-xs text-ink-500">The highest slab reached applies. With several gift options in a slab, the counter can pick any one in stock. Gifts are added automatically, cannot be removed from a qualifying bill, and can never be billed on their own.</p>
        </div>
        <Field label="Stores (none selected = all stores)"><StorePicker value={d.locations || []} onChange={(l) => set({ locations: l })} /></Field>
        <Field label="Note"><Textarea rows={2} value={d.description || ""} onChange={(e) => set({ description: e.target.value })} /></Field>
        {d.history?.length > 0 && <div className="rounded-xl bg-cream-100 p-3 text-xs text-ink-600">{d.history.slice(-5).map((h: any, i: number) => <div key={i}>{fmtDate(h.at, true)} · {h.userName}: {h.action}{h.note ? ` – ${h.note}` : ""}</div>)}</div>}
        <Badge tone="gold">Gift items: MRP ₹1 including GST</Badge>
      </div>
    </Modal>
  );
}
