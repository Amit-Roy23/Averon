"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo, useState } from "react";
import { clsx } from "clsx";
import { Plus, CheckCheck, X, Pencil, Trash2, Wallet, Clock, CircleCheck } from "lucide-react";
import { Badge, Button, Card, DataTable, Empty, Field, Input, Loading, Modal, PageHeader, Segmented, Select, Stat, Textarea, useToast } from "@/components/ui";
import { useSession } from "@/components/session";
import { api, useApi, qs } from "@/lib/client";
import { fmtDate, inr, ymd } from "@/lib/format";
import { EXPENSE_CATEGORIES, PAYMENT_LABEL } from "@/lib/constants";

type Range = "today" | "month" | "custom";
const firstOfMonth = () => { const d = new Date(); return ymd(new Date(d.getFullYear(), d.getMonth(), 1)); };

export default function ExpensesPage() {
  const { can, user, locations, activeLoc } = useSession();
  const { toast, confirm, prompt } = useToast();
  const manager = can("expenses.clear");
  const [range, setRange] = useState<Range>("today");
  const [from, setFrom] = useState(ymd());
  const [to, setTo] = useState(ymd());
  const [loc, setLoc] = useState(user.role === "operator" ? activeLoc?._id || "" : "");
  const [status, setStatus] = useState<string>(manager ? "pending" : "all");
  const [sel, setSel] = useState<string[]>([]);
  const [edit, setEdit] = useState<any>(null);
  const f = range === "today" ? ymd() : range === "month" ? firstOfMonth() : from;
  const t = range === "custom" ? to : ymd();
  const { data, mutate } = useApi<any>(`/api/expenses${qs({ from: f, to: t, location: loc, status })}`);
  const rows: any[] = data?.expenses || [];
  const pendingRows = rows.filter((r) => r.status === "pending");
  const selAmount = useMemo(() => rows.filter((r) => sel.includes(r._id)).reduce((a, r) => a + r.amount, 0), [rows, sel]);

  async function act(ids: string[], action: "clear" | "reject" | "reopen") {
    let note = "";
    if (action === "reject") { const r = await prompt({ title: `Reject ${ids.length} expense${ids.length > 1 ? "s" : ""}?`, input: { label: "Reason", required: true }, danger: true, confirmText: "Reject" }); if (r === null) return; note = r; }
    if (action === "clear" && ids.length > 1 && !(await confirm({ title: `Clear ${ids.length} expenses?`, text: `Total ${inr(rows.filter((r) => ids.includes(r._id)).reduce((a, r) => a + r.amount, 0))} will be marked as cleared.`, confirmText: "Clear" }))) return;
    try { const r = await api("/api/expenses/clear", { body: { ids, action, note } }); toast(`${r.updated} expense${r.updated === 1 ? "" : "s"} ${action === "clear" ? "cleared" : action === "reject" ? "rejected" : "reopened"}`); setSel([]); mutate(); }
    catch (e) { toast((e as Error).message, "error"); }
  }
  async function remove(r: any) {
    if (!(await confirm({ title: "Delete this expense?", text: `${r.category} · ${inr(r.amount)}`, danger: true, confirmText: "Delete" }))) return;
    try { await api(`/api/expenses/${r._id}`, { method: "DELETE" }); toast("Expense deleted"); mutate(); } catch (e) { toast((e as Error).message, "error"); }
  }
  const canEdit = (r: any) => r.status === "pending" && (manager || r.createdBy === user.id);
  const toggle = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const tone = (s: string) => (s === "cleared" ? "green" : s === "rejected" ? "red" : "amber");

  return (
    <div>
      <PageHeader title="Expenses" subtitle="Shop expenses paid from the counter, cleared by the manager"
        actions={<Button icon={<Plus className="h-4 w-4" />} onClick={() => setEdit({ date: ymd(), location: activeLoc?.type === "store" ? activeLoc._id : locations.find((l) => l.selectable)?._id || "", category: "", amount: "", mode: "cash", paidTo: "", description: "", reference: "" })}>Add expense</Button>} />

      <Card className="mb-4">
        <div className="flex flex-wrap items-end gap-3">
          <Segmented value={range} onChange={setRange} options={[{ value: "today", label: "Today" }, { value: "month", label: "This month" }, { value: "custom", label: "Custom" }]} />
          {range === "custom" && <>
            <Field label="From"><Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></Field>
            <Field label="To"><Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></Field>
          </>}
          {user.role !== "operator" && (
            <Select className="w-auto" value={loc} onChange={(e) => setLoc(e.target.value)}>
              <option value="">All stores</option>
              {locations.map((l) => <option key={l._id} value={l._id}>{l.name}</option>)}
            </Select>
          )}
          <Segmented className="ml-auto" value={status} onChange={(v) => { setStatus(v); setSel([]); }} options={[{ value: "pending", label: "Pending" }, { value: "cleared", label: "Cleared" }, { value: "rejected", label: "Rejected" }, { value: "all", label: "All" }]} />
        </div>
      </Card>

      {data && (
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Waiting to clear" value={inr(data.totals.pending)} hint={`${data.totals.pendingCount} expense${data.totals.pendingCount === 1 ? "" : "s"}`} tone="gold" icon={<Clock className="h-5 w-5" />} />
          <Stat label="Cleared" value={inr(data.totals.cleared)} hint={`${data.totals.clearedCount} expense${data.totals.clearedCount === 1 ? "" : "s"}`} tone="green" icon={<CircleCheck className="h-5 w-5" />} />
          <Stat label="Total spent" value={inr(data.totals.total)} hint="Pending + cleared" icon={<Wallet className="h-5 w-5" />} />
          <Stat label="Biggest head" value={data.totals.byCategory[0]?.category || "—"} hint={data.totals.byCategory[0] ? inr(data.totals.byCategory[0].amount) : undefined} tone="blue" />
        </div>
      )}

      {manager && pendingRows.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm">
          <span>{sel.length ? <><b>{sel.length}</b> selected · {inr(selAmount)}</> : <><b>{pendingRows.length}</b> expense{pendingRows.length > 1 ? "s" : ""} waiting to be cleared</>}</span>
          <div className="flex gap-2">
            {sel.length > 0 && <Button size="sm" variant="outline" icon={<X className="h-4 w-4" />} onClick={() => act(sel, "reject")}>Reject</Button>}
            <Button size="sm" icon={<CheckCheck className="h-4 w-4" />} onClick={() => act(sel.length ? sel : pendingRows.map((r) => r._id), "clear")}>{sel.length ? "Clear selected" : "Clear all"}</Button>
          </div>
        </div>
      )}

      <Card padded={false}>
        {!data ? <Loading /> : (
          <DataTable rows={rows} rowKey={(r: any) => r._id}
            empty={<Empty icon={<Wallet className="h-7 w-7" />} title="No expenses" text="Tea, courier, packing material and other counter expenses appear here." />}
            columns={[
              ...(manager ? [{ key: "x", header: <input type="checkbox" className="h-4 w-4 accent-brand-700" checked={pendingRows.length > 0 && pendingRows.every((r) => sel.includes(r._id))} onChange={(e) => setSel(e.target.checked ? pendingRows.map((r) => r._id) : [])} aria-label="Select all pending" />,
                cell: (r: any) => r.status === "pending" ? <input type="checkbox" className="h-4 w-4 accent-brand-700" checked={sel.includes(r._id)} onChange={() => toggle(r._id)} aria-label="Select" /> : null }] : []),
              { key: "d", header: "Date", cell: (r: any) => <span className="whitespace-nowrap text-xs">{fmtDate(r.date)}</span> },
              { key: "c", header: "Expense", cell: (r: any) => <div><div className="font-medium">{r.category}</div><div className="text-xs text-ink-500">{[r.paidTo && `To ${r.paidTo}`, r.description].filter(Boolean).join(" · ")}</div></div> },
              { key: "l", header: "Store", cell: (r: any) => r.location?.name },
              { key: "m", header: "Paid via", cell: (r: any) => <span className="text-xs">{PAYMENT_LABEL[r.mode] || r.mode}{r.reference ? ` · ${r.reference}` : ""}</span> },
              { key: "b", header: "Entered by", cell: (r: any) => <span className="text-xs">{r.createdByName}</span> },
              { key: "a", header: "Amount", className: "text-right", cell: (r: any) => <b>{inr(r.amount)}</b> },
              { key: "s", header: "Status", cell: (r: any) => <div><Badge tone={tone(r.status)}>{r.status}</Badge>{r.clearedByName && <div className="mt-0.5 text-[11px] text-ink-500">{r.clearedByName} · {fmtDate(r.clearedAt, true)}{r.clearNote ? ` · ${r.clearNote}` : ""}</div>}</div> },
              { key: "z", header: "", cell: (r: any) => (
                <div className="flex justify-end gap-1">
                  {manager && r.status === "pending" && <Button size="sm" variant="outline" onClick={() => act([r._id], "clear")}>Clear</Button>}
                  {user.role === "admin" && r.status !== "pending" && <Button size="sm" variant="ghost" onClick={() => act([r._id], "reopen")}>Reopen</Button>}
                  {canEdit(r) && <button className="rounded-lg p-1.5 text-ink-500 hover:bg-cream-200" title="Edit" onClick={() => setEdit({ ...r, location: r.location?._id, date: ymd(new Date(r.date)), amount: String(r.amount) })}><Pencil className="h-4 w-4" /></button>}
                  {(canEdit(r) || user.role === "admin") && <button className="rounded-lg p-1.5 text-ink-500 hover:bg-red-50 hover:text-red-600" title="Delete" onClick={() => remove(r)}><Trash2 className="h-4 w-4" /></button>}
                </div>
              ) },
            ]}
            mobile={(r: any) => (
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-2.5">
                    {manager && r.status === "pending" && <input type="checkbox" className="mt-1 h-4 w-4 accent-brand-700" checked={sel.includes(r._id)} onChange={() => toggle(r._id)} />}
                    <div className="min-w-0"><div className="font-medium">{r.category}</div><div className="truncate text-xs text-ink-500">{[fmtDate(r.date), r.location?.name, PAYMENT_LABEL[r.mode], r.paidTo].filter(Boolean).join(" · ")}</div>{r.description && <div className="truncate text-xs text-ink-500">{r.description}</div>}</div>
                  </div>
                  <div className="shrink-0 text-right"><b>{inr(r.amount)}</b><div><Badge tone={tone(r.status)}>{r.status}</Badge></div></div>
                </div>
                <div className={clsx("mt-2 flex flex-wrap justify-end gap-1.5", !(manager && r.status === "pending") && !canEdit(r) && "hidden")}>
                  {manager && r.status === "pending" && <Button size="sm" variant="outline" onClick={() => act([r._id], "clear")}>Clear</Button>}
                  {manager && r.status === "pending" && <Button size="sm" variant="ghost" onClick={() => act([r._id], "reject")}>Reject</Button>}
                  {canEdit(r) && <Button size="sm" variant="ghost" onClick={() => setEdit({ ...r, location: r.location?._id, date: ymd(new Date(r.date)), amount: String(r.amount) })}>Edit</Button>}
                  {canEdit(r) && <Button size="sm" variant="ghost" onClick={() => remove(r)}>Delete</Button>}
                </div>
              </div>
            )} />
        )}
      </Card>
      {edit && <ExpenseForm initial={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); mutate(); }} />}
    </div>
  );
}

function ExpenseForm({ initial, onClose, onSaved }: { initial: any; onClose: () => void; onSaved: () => void }) {
  const { locations, user } = useSession();
  const { toast } = useToast();
  const [e, setE] = useState(initial);
  const [custom, setCustom] = useState(!!initial.category && !EXPENSE_CATEGORIES.includes(initial.category));
  const [busy, setBusy] = useState(false);
  const locs = locations.filter((l) => user.role !== "operator" || user.locations.includes(l._id));
  async function save() {
    setBusy(true);
    try {
      if (e._id) await api(`/api/expenses/${e._id}`, { method: "PUT", body: e });
      else await api("/api/expenses", { body: e });
      toast(e._id ? "Expense updated" : "Expense added"); onSaved();
    } catch (err) { toast((err as Error).message, "error"); } finally { setBusy(false); }
  }
  return (
    <Modal open onClose={onClose} title={e._id ? "Edit expense" : "Add expense"} size="md"
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>{e._id ? "Save" : "Add expense"}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Expense type" required>
          {custom ? <div className="flex gap-2"><Input autoFocus value={e.category} onChange={(x) => setE({ ...e, category: x.target.value })} placeholder="Type of expense" /><Button variant="ghost" onClick={() => { setCustom(false); setE({ ...e, category: "" }); }}>List</Button></div>
            : <Select value={e.category} onChange={(x) => x.target.value === "__new" ? (setCustom(true), setE({ ...e, category: "" })) : setE({ ...e, category: x.target.value })}>
              <option value="">Select…</option>{EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}<option value="__new">+ Other (type it)</option>
            </Select>}
        </Field>
        <Field label="Amount (₹)" required><Input inputMode="decimal" value={e.amount} onChange={(x) => setE({ ...e, amount: x.target.value.replace(/[^\d.]/g, "") })} placeholder="0.00" /></Field>
        <Field label="Date"><Input type="date" value={e.date} max={ymd()} onChange={(x) => setE({ ...e, date: x.target.value })} /></Field>
        <Field label="Store">
          <Select value={e.location} onChange={(x) => setE({ ...e, location: x.target.value })}>{locs.map((l) => <option key={l._id} value={l._id}>{l.name}</option>)}</Select>
        </Field>
        <Field label="Paid via" className="sm:col-span-2">
          <Segmented value={e.mode} onChange={(v) => setE({ ...e, mode: v })} options={["cash", "upi", "card", "bank"].map((m) => ({ value: m, label: PAYMENT_LABEL[m] }))} />
        </Field>
        <Field label="Paid to"><Input value={e.paidTo} onChange={(x) => setE({ ...e, paidTo: x.target.value })} placeholder="Shop / person" /></Field>
        <Field label="Bill / ref no."><Input value={e.reference} onChange={(x) => setE({ ...e, reference: x.target.value })} /></Field>
        <Field label="Note" className="sm:col-span-2"><Textarea rows={2} value={e.description} onChange={(x) => setE({ ...e, description: x.target.value })} /></Field>
      </div>
      {e.mode === "cash" && <p className="mt-3 text-xs text-ink-500">Cash expenses are deducted from today&apos;s cash in hand in Day Close.</p>}
    </Modal>
  );
}
