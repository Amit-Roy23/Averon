"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import { Plus, BadgeCheck } from "lucide-react";
import { Badge, Button, Card, DataTable, Empty, Field, Input, Loading, Modal, PageHeader, Select, Toggle, useToast } from "@/components/ui";
import { useSession } from "@/components/session";
import { api, useApi } from "@/lib/client";

export default function SalespeoplePage() {
  const { data, mutate } = useApi<any>("/api/salespeople");
  const [edit, setEdit] = useState<any>(null);
  return (
    <div>
      <PageHeader title="Salespeople" subtitle="Salesmen & sales girls on the floor — selected on each bill for performance reports" actions={<Button icon={<Plus className="h-4 w-4" />} onClick={() => setEdit({ name: "", code: "", phone: "", location: "", active: true })}>Add</Button>} />
      <Card padded={false}>
        {!data ? <Loading /> : (
          <DataTable rows={data.salespeople} rowKey={(r: any) => r._id} onRowClick={(r: any) => setEdit({ ...r, location: r.location?._id || "" })} empty={<Empty icon={<BadgeCheck className="h-7 w-7" />} title="No salespeople yet" />}
            columns={[
              { key: "n", header: "Name", cell: (r: any) => <div className="font-medium">{r.name}</div> },
              { key: "c", header: "Code", cell: (r: any) => r.code },
              { key: "p", header: "Phone", cell: (r: any) => r.phone },
              { key: "l", header: "Store", cell: (r: any) => r.location?.name || "All stores" },
              { key: "s", header: "", cell: (r: any) => <Badge tone={r.active ? "green" : "gray"}>{r.active ? "Active" : "Inactive"}</Badge> },
            ]}
            mobile={(r: any) => <div className="flex justify-between"><div><div className="font-medium">{r.name}</div><div className="text-xs text-ink-500">{r.location?.name || "All stores"}</div></div><Badge tone={r.active ? "green" : "gray"}>{r.active ? "Active" : "Inactive"}</Badge></div>} />
        )}
      </Card>
      {edit && <SpModal value={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); mutate(); }} />}
    </div>
  );
}

function SpModal({ value, onClose, onSaved }: any) {
  const { stores } = useSession();
  const [s, setS] = useState<any>(value);
  const { toast } = useToast();
  async function save() {
    try { if (s._id) await api(`/api/salespeople/${s._id}`, { method: "PUT", body: s }); else await api("/api/salespeople", { body: s }); toast("Saved"); onSaved(); }
    catch (e) { toast((e as Error).message, "error"); }
  }
  return (
    <Modal open onClose={onClose} title={s._id ? s.name : "New salesperson"} size="sm" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={save}>Save</Button></>}>
      <div className="grid gap-3">
        <Field label="Name" required><Input value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} /></Field>
        <Field label="Code"><Input value={s.code || ""} onChange={(e) => setS({ ...s, code: e.target.value })} /></Field>
        <Field label="Phone"><Input value={s.phone || ""} onChange={(e) => setS({ ...s, phone: e.target.value })} /></Field>
        <Field label="Store"><Select value={s.location} onChange={(e) => setS({ ...s, location: e.target.value })}><option value="">All stores</option>{stores.map((x) => <option key={x._id} value={x._id}>{x.name}</option>)}</Select></Field>
        <Toggle checked={s.active} onChange={(v) => setS({ ...s, active: v })} label="Active" />
      </div>
    </Modal>
  );
}
