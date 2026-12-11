"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import { Plus } from "lucide-react";
import { Badge, Button, Card, DataTable, Field, Input, Loading, Modal, PageHeader, Select, Toggle, useToast } from "@/components/ui";
import { useSession } from "@/components/session";
import { api, useApi } from "@/lib/client";
import { ROLE_LABEL, type Role } from "@/lib/constants";
import { fmtDate } from "@/lib/format";

const ROLE_HELP: Record<Role, string> = {
  admin: "Full control: products, purchases, sales, GST, outlets, users. Can edit or delete finalized invoices.",
  manager: "Manages catalogue, purchases, stock, transfers (approves godown requests), promos and reports for all stores.",
  accountant: "Purchases & supplier payments, sales records, reports and GST returns.",
  operator: "Billing at assigned store only: scan, bill, print/WhatsApp, returns, request godown items. Cannot edit invoices or view other stores.",
};

export default function UsersPage() {
  const { data, mutate } = useApi<any>("/api/users");
  const [edit, setEdit] = useState<any>(null);
  if (!data) return <Loading />;
  return (
    <div>
      <PageHeader title="Users & Roles" subtitle="Admin → Accountant & Manager → Store operators" actions={<Button icon={<Plus className="h-4 w-4" />} onClick={() => setEdit({ role: "operator", locations: [], active: true })}>Add user</Button>} />
      <Card padded={false}>
        <DataTable rows={data.users} rowKey={(r: any) => r._id} onRowClick={(r: any) => setEdit({ ...r, locations: r.locations.map((l: any) => l._id) })}
          columns={[
            { key: "n", header: "Name", cell: (r: any) => <div><div className="font-medium">{r.name}</div><div className="text-xs text-ink-500">{r.email}</div></div> },
            { key: "r", header: "Role", cell: (r: any) => <Badge tone={r.role === "admin" ? "brand" : r.role === "operator" ? "gray" : "gold"}>{ROLE_LABEL[r.role as Role]}</Badge> },
            { key: "l", header: "Stores", cell: (r: any) => (r.role === "operator" ? r.locations.map((l: any) => l.name).join(", ") : "All") },
            { key: "a", header: "Last login", cell: (r: any) => <span className="text-xs">{r.lastLoginAt ? fmtDate(r.lastLoginAt, true) : "Never"}</span> },
            { key: "s", header: "", cell: (r: any) => !r.active && <Badge tone="red">Disabled</Badge> },
          ]}
          mobile={(r: any) => <div className="flex justify-between"><div><div className="font-medium">{r.name}</div><div className="text-xs text-ink-500">{r.email}</div></div><Badge>{ROLE_LABEL[r.role as Role]}</Badge></div>} />
      </Card>
      {edit && <UserModal value={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); mutate(); }} />}
    </div>
  );
}

function UserModal({ value, onClose, onSaved }: any) {
  const { stores } = useSession();
  const [u, setU] = useState<any>({ ...value, password: "" });
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  const set = (k: string) => (e: any) => setU({ ...u, [k]: e.target.value });
  async function save() {
    setBusy(true);
    try {
      const body = { ...u }; if (!body.password) delete body.password;
      if (u._id) await api(`/api/users/${u._id}`, { method: "PUT", body }); else await api("/api/users", { body });
      toast("Saved"); onSaved();
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  }
  return (
    <Modal open onClose={onClose} title={u._id ? u.name : "New user"} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Save</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" required><Input value={u.name || ""} onChange={set("name")} /></Field>
        <Field label="Mobile"><Input value={u.phone || ""} onChange={set("phone")} /></Field>
        <Field label="Email (login)" required className="sm:col-span-2"><Input type="email" value={u.email || ""} onChange={set("email")} /></Field>
        <Field label={u._id ? "New password" : "Password"} required={!u._id} hint={u._id ? "Leave empty to keep current" : "At least 8 characters"} className="sm:col-span-2"><Input type="password" value={u.password} onChange={set("password")} autoComplete="new-password" /></Field>
        <Field label="Role" className="sm:col-span-2"><Select value={u.role} onChange={set("role")}>{(Object.keys(ROLE_LABEL) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select></Field>
        <p className="rounded-xl bg-cream-100 px-3 py-2 text-xs text-ink-700 sm:col-span-2">{ROLE_HELP[u.role as Role]}</p>
        {u.role === "operator" && (
          <div className="sm:col-span-2"><span className="label">Assigned store(s)</span>
            <div className="flex flex-wrap gap-2">{stores.map((s) => { const on = u.locations.includes(s._id); return (
              <button type="button" key={s._id} onClick={() => setU({ ...u, locations: on ? u.locations.filter((x: string) => x !== s._id) : [...u.locations, s._id] })} className={`rounded-full border px-3 py-1.5 text-sm ${on ? "border-brand-600 bg-brand-50 text-brand-800" : "border-cream-300"}`}>{s.name}</button>); })}</div>
          </div>
        )}
        {u._id && <div className="sm:col-span-2"><Toggle checked={u.active} onChange={(v) => setU({ ...u, active: v })} label="Active" description="Disabled users are signed out immediately" /></div>}
      </div>
    </Modal>
  );
}
