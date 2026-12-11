"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import { Plus, ArrowRight, Check, X, ScanBarcode, Trash2 } from "lucide-react";
import { Badge, Button, Card, DataTable, Empty, Field, Input, Loading, Modal, PageHeader, SearchInput, Select, Textarea, useDebounced, useToast, Segmented } from "@/components/ui";
import { useSession } from "@/components/session";
import { api, useApi, qs } from "@/lib/client";
import { fmtDate } from "@/lib/format";

const tone = (s: string) => (s === "approved" ? "green" : s === "pending" ? "amber" : "red") as any;
const attrs = (o: any) => Object.entries(o || {}).filter(([k, v]) => v && k !== "colorCode").map(([, v]) => v).join(" · ");

export default function TransfersPage() {
  const { can } = useSession();
  const [status, setStatus] = useState("");
  const { data, mutate } = useApi<any>(`/api/transfers${qs({ status })}`);
  const [creating, setCreating] = useState(false);
  const [view, setView] = useState<any>(null);
  const { toast, prompt } = useToast();
  async function act(t: any, action: string) {
    const note = action === "reject" ? await prompt({ title: "Reject transfer", input: { label: "Reason" }, confirmText: "Reject", danger: true }) : "";
    if (note === null) return;
    try { await api(`/api/transfers/${t._id}`, { method: "PUT", body: { action, note } }); toast(`Transfer ${action}d`); setView(null); mutate(); }
    catch (e) { toast((e as Error).message, "error"); }
  }
  return (
    <div>
      <PageHeader title="Stock Transfers" subtitle={can("transfers.approve") ? "Move stock between godown and stores. Requests from operators need your approval." : "Request articles from the godown. A manager/admin approves the transfer."}
        actions={<Button icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>{can("transfers.approve") ? "New transfer" : "Request items"}</Button>} />
      <Segmented className="mb-3" value={status} onChange={setStatus} options={[{ value: "", label: "All" }, { value: "pending", label: "Pending" }, { value: "approved", label: "Approved" }, { value: "rejected", label: "Rejected" }]} />
      <Card padded={false}>
        {!data ? <Loading /> : (
          <DataTable rows={data.transfers} rowKey={(r: any) => r._id} onRowClick={setView} empty={<Empty title="No transfers" />}
            columns={[
              { key: "n", header: "Transfer", cell: (r: any) => <div><div className="font-medium">{r.number}</div><div className="text-xs text-ink-500">{fmtDate(r.createdAt, true)}</div></div> },
              { key: "r", header: "Route", cell: (r: any) => <span className="flex items-center gap-1.5">{r.from?.name}<ArrowRight className="h-3.5 w-3.5 text-ink-400" />{r.to?.name}</span> },
              { key: "i", header: "Items", cell: (r: any) => `${r.items.length} items · ${r.items.reduce((s: number, i: any) => s + i.qty, 0)} pcs` },
              { key: "b", header: "Requested by", cell: (r: any) => r.requestedByName },
              { key: "s", header: "Status", cell: (r: any) => <Badge tone={tone(r.status)}>{r.status}</Badge> },
            ]}
            mobile={(r: any) => <div className="flex justify-between gap-2"><div><div className="font-medium">{r.from?.name} → {r.to?.name}</div><div className="text-xs text-ink-500">{r.number} · {r.items.length} items</div></div><Badge tone={tone(r.status)}>{r.status}</Badge></div>} />
        )}
      </Card>
      <Modal open={!!view} onClose={() => setView(null)} title={view?.number} size="lg"
        footer={view?.status === "pending" && <>
          <Button variant="ghost" onClick={() => act(view, "cancel")}>Cancel request</Button>
          {can("transfers.approve") && <><Button variant="danger" icon={<X className="h-4 w-4" />} onClick={() => act(view, "reject")}>Reject</Button><Button icon={<Check className="h-4 w-4" />} onClick={() => act(view, "approve")}>Approve &amp; move stock</Button></>}
        </>}>
        {view && <div className="space-y-3">
          <div className="flex items-center gap-2 font-medium">{view.from?.name}<ArrowRight className="h-4 w-4" />{view.to?.name}<Badge tone={tone(view.status)}>{view.status}</Badge></div>
          <ul className="divide-y divide-cream-200 rounded-xl border border-cream-200">{view.items.map((i: any) => <li key={i.variant} className="flex justify-between px-3 py-2 text-sm"><span>{i.name}<span className="block text-xs text-ink-500">{i.barcode}</span></span><b>{i.qty}</b></li>)}</ul>
          <p className="text-sm text-ink-500">Requested by {view.requestedByName}{view.notes ? ` · “${view.notes}”` : ""}</p>
          {view.decidedByName && <p className="text-sm text-ink-500">{view.status} by {view.decidedByName} on {fmtDate(view.decidedAt, true)}{view.decisionNote ? ` · ${view.decisionNote}` : ""}</p>}
        </div>}
      </Modal>
      {creating && <NewTransfer onClose={() => setCreating(false)} onDone={() => { setCreating(false); mutate(); }} />}
    </div>
  );
}

function NewTransfer({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { locations, activeLoc, user, can } = useSession();
  const godown = locations.find((l) => l.type === "godown");
  const [from, setFrom] = useState(godown?._id || "");
  const [to, setTo] = useState(user.role === "operator" ? activeLoc?._id || "" : locations.find((l) => l.type === "store")?._id || "");
  const [items, setItems] = useState<any[]>([]);
  const [q, setQ] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const dq = useDebounced(q);
  const { toast } = useToast();
  const { data } = useApi<any>(from ? `/api/stock${qs({ location: from, q: dq, inStock: 1, limit: 30 })}` : null);
  const add = (r: any) => setItems((xs) => xs.some((x) => x.variant === r.variant) ? xs.map((x) => x.variant === r.variant ? { ...x, qty: Math.min(r.qty, x.qty + 1) } : x) : [...xs, { variant: r.variant, name: r.name, attrs: r.attrs, barcode: r.barcode, max: r.qty, qty: 1 }]);
  const fromOpts = user.role === "operator" ? locations.filter((l) => l.type === "godown") : locations;
  const toOpts = user.role === "operator" ? locations.filter((l) => l.selectable) : locations;
  async function submit() {
    setBusy(true);
    try { const r = await api("/api/transfers", { body: { from, to, items: items.map((i) => ({ variant: i.variant, qty: i.qty })), notes } }); toast(r.transfer.status === "approved" ? "Stock transferred" : "Request sent for approval"); onDone(); }
    catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  }
  return (
    <Modal open onClose={onClose} title={can("transfers.approve") ? "New stock transfer" : "Request items from godown"} size="xl"
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={!items.length || !from || !to} loading={busy} onClick={submit}>{can("transfers.approve") ? "Transfer now" : "Send request"}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="From"><Select value={from} onChange={(e) => { setFrom(e.target.value); setItems([]); }}><option value="">Select…</option>{fromOpts.map((l) => <option key={l._id} value={l._id}>{l.name} ({l.type})</option>)}</Select></Field>
        <Field label="To"><Select value={to} onChange={(e) => setTo(e.target.value)}><option value="">Select…</option>{toOpts.filter((l) => l._id !== from).map((l) => <option key={l._id} value={l._id}>{l.name} ({l.type})</option>)}</Select></Field>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div>
          <SearchInput value={q} onChange={setQ} placeholder="Search articles at source / scan barcode" />
          <div className="mt-2 max-h-72 overflow-y-auto rounded-xl border border-cream-200">
            {!data ? <Loading /> : !data.items.length ? <p className="p-4 text-sm text-ink-500">No stock found.</p> : data.items.map((r: any) => (
              <button key={r._id} onClick={() => add(r)} className="flex w-full items-center justify-between gap-2 border-b border-cream-100 px-3 py-2 text-left text-sm hover:bg-cream-50">
                <span className="min-w-0"><span className="block truncate font-medium">{r.name}</span><span className="block truncate text-xs text-ink-500">{[attrs(r.attrs), r.barcode].filter(Boolean).join(" · ")}</span></span>
                <Badge tone="green">{r.qty}</Badge>
              </button>
            ))}
          </div>
        </div>
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold"><ScanBarcode className="h-4 w-4" />Selected ({items.length})</div>
          {!items.length ? <p className="rounded-xl border border-dashed border-cream-300 p-4 text-sm text-ink-500">Tap articles on the left to add.</p> : (
            <ul className="divide-y divide-cream-200 rounded-xl border border-cream-200">
              {items.map((i, n) => (
                <li key={i.variant} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                  <span className="min-w-0"><span className="block truncate">{i.name}</span><span className="text-xs text-ink-500">{attrs(i.attrs)} · max {i.max}</span></span>
                  <span className="flex items-center gap-1"><Input className="h-9 w-16 py-1 text-center" inputMode="numeric" value={i.qty} onChange={(e) => setItems(items.map((x, j) => j === n ? { ...x, qty: Math.min(x.max, Number(e.target.value) || 1) } : x))} />
                    <button onClick={() => setItems(items.filter((_, j) => j !== n))} className="p-1 text-ink-400 hover:text-red-600"><Trash2 className="h-4 w-4" /></button></span>
                </li>
              ))}
            </ul>
          )}
          <Textarea className="mt-3" placeholder="Note (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
      </div>
    </Modal>
  );
}
