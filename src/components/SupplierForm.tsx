"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import { Button, Field, Input, Modal, Select, Textarea, useToast } from "./ui";
import { api } from "@/lib/client";
import { STATES } from "@/lib/states";

export function SupplierModal({ value, onClose, onSaved }: { value: any; onClose: () => void; onSaved: (s: any) => void }) {
  const [s, setS] = useState<any>(value);
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  const set = (k: string) => (e: any) => setS({ ...s, [k]: e.target.value });
  async function save() {
    setBusy(true);
    try {
      const r = s._id ? await api(`/api/suppliers/${s._id}`, { method: "PUT", body: s }) : await api("/api/suppliers", { body: s });
      toast("Supplier saved"); onSaved(r.supplier);
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  }
  return (
    <Modal open onClose={onClose} title={s._id ? "Edit supplier" : "New supplier"} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Save</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" required className="sm:col-span-2"><Input value={s.name || ""} onChange={set("name")} autoFocus /></Field>
        <Field label="Contact person"><Input value={s.contactPerson || ""} onChange={set("contactPerson")} /></Field>
        <Field label="Phone"><Input value={s.phone || ""} onChange={set("phone")} inputMode="tel" /></Field>
        <Field label="GSTIN"><Input className="uppercase" value={s.gstin || ""} onChange={(e) => setS({ ...s, gstin: e.target.value.toUpperCase(), stateCode: e.target.value.length >= 2 ? e.target.value.slice(0, 2) : s.stateCode })} /></Field>
        <Field label="State"><Select value={s.stateCode || ""} onChange={set("stateCode")}><option value="">—</option>{STATES.map((x) => <option key={x.code} value={x.code}>{x.code} – {x.name}</option>)}</Select></Field>
        <Field label="Email"><Input value={s.email || ""} onChange={set("email")} /></Field>
        <Field label="Address"><Input value={s.address || ""} onChange={set("address")} /></Field>
        <Field label="Notes" className="sm:col-span-2"><Textarea value={s.notes || ""} onChange={set("notes")} /></Field>
      </div>
    </Modal>
  );
}
