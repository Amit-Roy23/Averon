"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import { Plus, Pencil, Trash2, FolderTree, GripVertical, Layers } from "lucide-react";
import { Badge, Button, Card, Empty, Field, Input, Loading, Modal, PageHeader, Select, Toggle, useToast } from "@/components/ui";
import { api, useApi } from "@/lib/client";

type Attr = { key?: string; label: string; type: string; options: string[]; required: boolean; variant: boolean };

export default function CategoriesPage() {
  const { data, mutate } = useApi<any>("/api/categories");
  const { data: tax } = useApi<any>("/api/tax-classes");
  const [edit, setEdit] = useState<any>(null);
  const { toast, confirm } = useToast();
  if (!data) return <Loading />;
  const all = data.categories;
  const tops = all.filter((c: any) => !c.parent);

  async function del(c: any) {
    if (!(await confirm({ title: `Delete ${c.name}?`, danger: true, confirmText: "Delete" }))) return;
    try { await api(`/api/categories/${c._id}`, { method: "DELETE" }); mutate(); toast("Deleted"); } catch (e) { toast((e as Error).message, "error"); }
  }

  return (
    <div>
      <PageHeader title="Categories & Attributes" subtitle="Define product types (sarees, inner garments…) and the details captured for each"
        actions={<Button icon={<Plus className="h-4 w-4" />} onClick={() => setEdit({ name: "", parent: "", attributes: [], hsn: "", taxClass: "", active: true })}>Add category</Button>} />
      {!tops.length ? <Card><Empty icon={<FolderTree className="h-7 w-7" />} title="No categories" /></Card> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {tops.map((c: any) => (
            <Card key={c._id} title={<span className="flex items-center gap-2"><Layers className="h-4 w-4 text-brand-600" />{c.name}{!c.active && <Badge tone="red">Inactive</Badge>}</span>}
              actions={<><Button size="icon" variant="ghost" onClick={() => setEdit({ ...c, taxClass: c.taxClass?._id || "" })}><Pencil className="h-4 w-4" /></Button><Button size="icon" variant="ghost" onClick={() => del(c)}><Trash2 className="h-4 w-4" /></Button></>}>
              <div className="mb-3 text-xs text-ink-500">HSN {c.hsn || "—"} · {c.taxClass?.name || "No GST class"}</div>
              <div className="mb-3 flex flex-wrap gap-1.5">
                {c.attributes.map((a: any) => <Badge key={a.key} tone={a.variant ? "gold" : "gray"}>{a.label}{a.required ? "*" : ""}</Badge>)}
                {!c.attributes.length && <span className="text-xs text-ink-400">No attributes</span>}
              </div>
              <div className="border-t border-cream-200 pt-3">
                <div className="mb-2 flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-ink-400">Sub-categories
                  <button className="text-brand-700 normal-case tracking-normal hover:underline" onClick={() => setEdit({ name: "", parent: c._id, attributes: [], hsn: "", taxClass: "", active: true })}>+ Add</button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {all.filter((s: any) => s.parent === c._id).map((s: any) => (
                    <button key={s._id} onClick={() => setEdit({ ...s, taxClass: s.taxClass?._id || "" })} className="rounded-full border border-cream-300 px-2.5 py-1 text-xs hover:border-brand-300 hover:bg-brand-50">{s.name}</button>
                  ))}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
      <p className="mt-4 text-xs text-ink-500"><Badge tone="gold">Gold</Badge> attributes vary per variant/barcode (e.g. size, colour). Others describe the whole product (e.g. fabric).</p>
      {edit && <CategoryModal value={edit} tops={tops} taxClasses={tax?.taxClasses || []} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); mutate(); }} />}
    </div>
  );
}

function CategoryModal({ value, tops, taxClasses, onClose, onSaved }: any) {
  const [c, setC] = useState<any>({ ...value, parent: value.parent || "" });
  const [attrs, setAttrs] = useState<Attr[]>(value.attributes.map((a: any) => ({ ...a, options: a.options || [] })));
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  const setA = (i: number, p: Partial<Attr>) => setAttrs(attrs.map((a, j) => (j === i ? { ...a, ...p } : a)));
  async function save() {
    setBusy(true);
    try {
      const body = { ...c, attributes: attrs };
      if (c._id) await api(`/api/categories/${c._id}`, { method: "PUT", body }); else await api("/api/categories", { body });
      toast("Saved"); onSaved();
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  }
  return (
    <Modal open onClose={onClose} title={c._id ? `Edit ${c.name}` : "New category"} size="lg" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Save</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" required><Input value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} /></Field>
        <Field label="Parent category"><Select value={c.parent} onChange={(e) => setC({ ...c, parent: e.target.value })}><option value="">— Top level —</option>{tops.filter((t: any) => t._id !== c._id).map((t: any) => <option key={t._id} value={t._id}>{t.name}</option>)}</Select></Field>
        <Field label="HSN code"><Input value={c.hsn || ""} onChange={(e) => setC({ ...c, hsn: e.target.value })} /></Field>
        <Field label="GST class"><Select value={c.taxClass || ""} onChange={(e) => setC({ ...c, taxClass: e.target.value })}><option value="">{c.parent ? "Inherit from parent" : "None"}</option>{taxClasses.map((t: any) => <option key={t._id} value={t._id}>{t.name}</option>)}</Select></Field>
        {!c.parent && <div className="sm:col-span-2"><Toggle checked={!!c.branded} onChange={(v) => setC({ ...c, branded: v })} label="Branded products" description="New products in this category use the supplier's barcode (e.g. inner garments). Off = barcodes are generated (e.g. sarees)." /></div>}
        <div className="sm:col-span-2"><Toggle checked={c.active} onChange={(v) => setC({ ...c, active: v })} label="Active" /></div>
      </div>
      <div className="mt-5 flex items-center justify-between">
        <h3 className="font-semibold">Attributes</h3>
        <Button size="sm" variant="outline" icon={<Plus className="h-4 w-4" />} onClick={() => setAttrs([...attrs, { label: "", type: "text", options: [], required: false, variant: false }])}>Add attribute</Button>
      </div>
      <div className="mt-3 space-y-2.5">
        {attrs.map((a, i) => (
          <div key={i} className="rounded-2xl border border-cream-300 p-3">
            <div className="grid items-end gap-2.5 sm:grid-cols-[auto_1.2fr_1fr_auto]">
              <GripVertical className="hidden h-5 w-5 self-center text-ink-300 sm:block" />
              <Field label="Label"><Input value={a.label} onChange={(e) => setA(i, { label: e.target.value })} placeholder="e.g. Fabric, Size, Cup size" /></Field>
              <Field label="Type"><Select value={a.type} onChange={(e) => setA(i, { type: e.target.value })}><option value="text">Text</option><option value="number">Number</option><option value="select">Dropdown</option><option value="color">Colour code</option></Select></Field>
              <Button variant="ghost" size="icon" onClick={() => setAttrs(attrs.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
            </div>
            {a.type === "select" && <Field label="Options (comma separated)" className="mt-2.5"><Input value={a.options.join(", ")} onChange={(e) => setA(i, { options: e.target.value.split(",").map((x) => x.trimStart()) })} /></Field>}
            <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
              <Toggle checked={a.required} onChange={(v) => setA(i, { required: v })} label="Required" />
              <Toggle checked={a.variant} onChange={(v) => setA(i, { variant: v })} label="Varies per barcode" description="Size, colour etc." />
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}
