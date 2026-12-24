"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from "react";
import { Plus, Trash2, Download, Mail, Save } from "lucide-react";
import { Button, Card, Field, Input, Loading, Modal, PageHeader, Segmented, Select, Toggle, useToast } from "@/components/ui";
import { useSession } from "@/components/session";
import { api, useApi } from "@/lib/client";

export default function SettingsPage() {
  const { data, mutate } = useApi<any>("/api/settings");
  const [tab, setTab] = useState("business");
  const [s, setS] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  const { reload } = useSession();
  useEffect(() => { if (data) setS({ ...data.settings, reportEmails: (data.settings.reportEmails || []).join(", ") }); }, [data]);
  if (!s) return <Loading />;
  const set = (k: string) => (e: any) => setS({ ...s, [k]: e.target.value });
  const setW = (k: string, v: any) => setS({ ...s, whatsapp: { ...s.whatsapp, [k]: v } });
  const setM = (k: string, v: any) => setS({ ...s, smtp: { ...s.smtp, [k]: v } });
  async function save() {
    setBusy(true);
    const lp = s.labelPrinter || {};
    const mm = (v: any, d: number, min = 10, max = 200) => Math.min(max, Math.max(min, Number(v) || d));
    try { await api("/api/settings", { method: "PUT", body: { ...s, labelPrinter: { width: mm(lp.width, 50), height: mm(lp.height, 25), across: Math.min(4, Math.max(1, Number(lp.across) || 1)), gap: mm(lp.gap, 2, 0, 20), transportWidth: mm(lp.transportWidth, 100, 40), transportHeight: mm(lp.transportHeight, 75, 30, 300) }, creditNoteValidityDays: Number(s.creditNoteValidityDays) || 0, smtp: { ...s.smtp, port: Number(s.smtp?.port) || undefined } } }); toast("Settings saved"); mutate(); reload(); }
    catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  }
  async function testMail() {
    try { await save(); const r = await api("/api/settings/test-email", { method: "POST" }); toast(`Test e-mail sent to ${r.to.join(", ")}`); }
    catch (e) { toast((e as Error).message, "error"); }
  }
  return (
    <div>
      <PageHeader title="Settings" actions={tab !== "gst" && tab !== "backup" && <Button loading={busy} onClick={save} icon={<Save className="h-4 w-4" />}>Save</Button>} />
      <Segmented className="mb-4 flex-wrap" value={tab} onChange={setTab} options={[{ value: "business", label: "Business" }, { value: "billing", label: "Billing" }, { value: "gst", label: "GST rates" }, { value: "printers", label: "Sticker printer" }, { value: "whatsapp", label: "WhatsApp" }, { value: "email", label: "E-mail" }, { value: "backup", label: "Backup" }]} />
      {tab === "business" && (
        <Card><div className="grid gap-4 sm:grid-cols-2">
          <Field label="Business name"><Input value={s.businessName || ""} onChange={set("businessName")} /></Field>
          <Field label="Tagline"><Input value={s.tagline || ""} onChange={set("tagline")} /></Field>
          <Field label="Owner"><Input value={s.ownerName || ""} onChange={set("ownerName")} /></Field>
          <Field label="Phone"><Input value={s.phone || ""} onChange={set("phone")} /></Field>
          <Field label="Address" className="sm:col-span-2"><Input value={s.address || ""} onChange={set("address")} /></Field>
          <Field label="Daily report e-mail recipients" hint="Comma separated. Admin users are always included." className="sm:col-span-2"><Input value={s.reportEmails} onChange={set("reportEmails")} /></Field>
        </div></Card>
      )}
      {tab === "billing" && (
        <Card><div className="grid gap-5 sm:grid-cols-2">
          <Field label="Customer discount & promo code" hint="Whether a customer's special discount and a promo code can apply together">
            <Select value={s.discountMode} onChange={set("discountMode")}><option value="both">Both can apply together</option><option value="either">Only one — whichever is better for the customer</option></Select>
          </Field>
          <Field label="Credit note validity (days)" hint="0 = never expires"><Input inputMode="numeric" value={s.creditNoteValidityDays ?? ""} onChange={set("creditNoteValidityDays")} /></Field>
          <Field label="Barcode prefix" hint="For auto-generated barcodes of unbranded products"><Input maxLength={4} className="uppercase" value={s.barcodePrefix || ""} onChange={(e) => setS({ ...s, barcodePrefix: e.target.value.toUpperCase() })} /></Field>
          <div className="sm:col-span-2"><Toggle checked={s.showDemoLogins !== false} onChange={(v) => setS({ ...s, showDemoLogins: v })} label="Show demo logins on the sign-in page" description="Demo accounts are listed only while their original demo password is unchanged. Turn off once you go live." /></div>
          <div className="flex items-end"><Toggle checked={!!s.allowNegativeStock} onChange={(v) => setS({ ...s, allowNegativeStock: v })} label="Allow billing without stock" description="Not recommended — stock can go negative" /></div>
        </div></Card>
      )}
      {tab === "gst" && <TaxClasses />}
      {tab === "printers" && (
        <Card title="Thermal sticker printer (roll labels)">
          <p className="mb-4 text-sm text-ink-500">Enter the size of the sticker roll loaded in the thermal label printer (TSC, Zebra, TVS, Honeywell…). MRP stickers and transport stickers print exactly one roll row per page, so the printer stays in sync with the gaps between stickers. Set the same size in the printer driver.</p>
          <div className="grid gap-4 sm:grid-cols-4">
            <Field label="MRP sticker width (mm)"><Input inputMode="decimal" value={s.labelPrinter?.width ?? 50} onChange={(e) => setS({ ...s, labelPrinter: { ...s.labelPrinter, width: e.target.value } })} /></Field>
            <Field label="MRP sticker height (mm)"><Input inputMode="decimal" value={s.labelPrinter?.height ?? 25} onChange={(e) => setS({ ...s, labelPrinter: { ...s.labelPrinter, height: e.target.value } })} /></Field>
            <Field label="Stickers across the roll"><Select value={s.labelPrinter?.across ?? 1} onChange={(e) => setS({ ...s, labelPrinter: { ...s.labelPrinter, across: Number(e.target.value) } })}>{[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}-up</option>)}</Select></Field>
            <Field label="Gap between (mm)"><Input inputMode="decimal" value={s.labelPrinter?.gap ?? 2} onChange={(e) => setS({ ...s, labelPrinter: { ...s.labelPrinter, gap: e.target.value } })} /></Field>
            <Field label="Transport sticker width (mm)"><Input inputMode="decimal" value={s.labelPrinter?.transportWidth ?? 100} onChange={(e) => setS({ ...s, labelPrinter: { ...s.labelPrinter, transportWidth: e.target.value } })} /></Field>
            <Field label="Transport sticker height (mm)"><Input inputMode="decimal" value={s.labelPrinter?.transportHeight ?? 75} onChange={(e) => setS({ ...s, labelPrinter: { ...s.labelPrinter, transportHeight: e.target.value } })} /></Field>
          </div>
        </Card>
      )}
      {tab === "whatsapp" && (
        <Card><div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><Toggle checked={!!s.whatsapp?.enabled} onChange={(v) => setW("enabled", v)} label="Enable WhatsApp Business API (Meta Cloud API)" description="Invoices, credit notes and OTPs are sent from your own WhatsApp Business number" /></div>
          <Field label="Phone number ID"><Input value={s.whatsapp?.phoneNumberId || ""} onChange={(e) => setW("phoneNumberId", e.target.value)} /></Field>
          <Field label="Permanent access token"><Input type="password" value={s.whatsapp?.accessToken || ""} onChange={(e) => setW("accessToken", e.target.value)} /></Field>
          <Field label="Graph API version"><Input value={s.whatsapp?.apiVersion || "v21.0"} onChange={(e) => setW("apiVersion", e.target.value)} /></Field>
          <Field label="Template language"><Input value={s.whatsapp?.templateLanguage || "en"} onChange={(e) => setW("templateLanguage", e.target.value)} /></Field>
          <Field label="Invoice template name" hint="Approved template with a DOCUMENT header and body {{1}} name, {{2}} invoice no., {{3}} amount. Leave empty to send as a normal document (only within 24h of customer message)."><Input value={s.whatsapp?.invoiceTemplate || ""} onChange={(e) => setW("invoiceTemplate", e.target.value)} /></Field>
          <Field label="OTP template name" hint="Approved AUTHENTICATION template used for credit-note OTPs"><Input value={s.whatsapp?.otpTemplate || ""} onChange={(e) => setW("otpTemplate", e.target.value)} /></Field>
        </div></Card>
      )}
      {tab === "email" && (
        <Card actions={<Button variant="outline" size="sm" icon={<Mail className="h-4 w-4" />} onClick={testMail}>Send test</Button>} title="SMTP for daily summary e-mails">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="SMTP host" hint="e.g. smtp.gmail.com"><Input value={s.smtp?.host || ""} onChange={(e) => setM("host", e.target.value)} /></Field>
            <Field label="Port"><Input inputMode="numeric" value={s.smtp?.port || ""} onChange={(e) => setM("port", e.target.value)} placeholder="587" /></Field>
            <Field label="Username"><Input value={s.smtp?.user || ""} onChange={(e) => setM("user", e.target.value)} /></Field>
            <Field label="Password / app password"><Input type="password" value={s.smtp?.pass || ""} onChange={(e) => setM("pass", e.target.value)} /></Field>
            <Field label="From address"><Input value={s.smtp?.from || ""} onChange={(e) => setM("from", e.target.value)} placeholder="Averon <reports@yourdomain.com>" /></Field>
            <div className="flex items-end"><Toggle checked={!!s.smtp?.secure} onChange={(v) => setM("secure", v)} label="Use SSL (port 465)" /></div>
          </div>
        </Card>
      )}
      {tab === "backup" && (
        <Card title="Database backup">
          <p className="mb-4 text-sm text-ink-700">Download a complete JSON copy of all records (products, stock, invoices, purchases, customers…). Your MongoDB Atlas cluster also keeps automatic backups.</p>
          <a href="/api/backup"><Button icon={<Download className="h-4 w-4" />}>Download backup</Button></a>
        </Card>
      )}
    </div>
  );
}

function TaxClasses() {
  const { data, mutate } = useApi<any>("/api/tax-classes");
  const [edit, setEdit] = useState<any>(null);
  const { toast, confirm } = useToast();
  if (!data) return <Loading />;
  async function save() {
    try {
      const body = { ...edit, slabs: edit.slabs.map((x: any) => ({ upTo: x.upTo === "" || x.upTo === null ? null : Number(x.upTo), rate: Number(x.rate) })) };
      if (edit._id) await api(`/api/tax-classes/${edit._id}`, { method: "PUT", body }); else await api("/api/tax-classes", { body });
      toast("Saved"); setEdit(null); mutate();
    } catch (e) { toast((e as Error).message, "error"); }
  }
  async function del(t: any) {
    if (!(await confirm({ title: `Delete ${t.name}?`, danger: true }))) return;
    try { await api(`/api/tax-classes/${t._id}`, { method: "DELETE" }); mutate(); } catch (e) { toast((e as Error).message, "error"); }
  }
  return (
    <Card title="GST classes" actions={<Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setEdit({ name: "", slabs: [{ upTo: "", rate: "5" }] })}>Add</Button>}>
      <p className="mb-4 text-sm text-ink-500">Assign a GST class to each category (or product). Slabs pick the rate by the per-piece taxable value — e.g. apparel 5% up to ₹2,500 and 18% above.</p>
      <ul className="divide-y divide-cream-200">
        {data.taxClasses.map((t: any) => (
          <li key={t._id} className="flex items-center justify-between gap-3 py-3">
            <button className="text-left" onClick={() => setEdit({ ...t, slabs: t.slabs.map((x: any) => ({ upTo: x.upTo ?? "", rate: String(x.rate) })) })}>
              <div className="font-medium">{t.name}</div>
              <div className="text-xs text-ink-500">{t.slabs.map((x: any) => (x.upTo === null ? `${x.rate}% above` : `${x.rate}% up to ₹${x.upTo}`)).join(" · ")}</div>
            </button>
            <Button size="icon" variant="ghost" onClick={() => del(t)}><Trash2 className="h-4 w-4" /></Button>
          </li>
        ))}
      </ul>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?._id ? "Edit GST class" : "New GST class"} size="sm" footer={<><Button variant="ghost" onClick={() => setEdit(null)}>Cancel</Button><Button onClick={save}>Save</Button></>}>
        {edit && <div className="space-y-3">
          <Field label="Name"><Input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
          {edit.slabs.map((x: any, i: number) => (
            <div key={i} className="flex items-end gap-2">
              <Field label="Up to ₹ (per piece, blank = no limit)" className="flex-1"><Input inputMode="decimal" value={x.upTo} onChange={(e) => setEdit({ ...edit, slabs: edit.slabs.map((y: any, j: number) => (j === i ? { ...y, upTo: e.target.value } : y)) })} /></Field>
              <Field label="GST %" className="w-24"><Input inputMode="decimal" value={x.rate} onChange={(e) => setEdit({ ...edit, slabs: edit.slabs.map((y: any, j: number) => (j === i ? { ...y, rate: e.target.value } : y)) })} /></Field>
              {edit.slabs.length > 1 && <Button variant="ghost" size="icon" onClick={() => setEdit({ ...edit, slabs: edit.slabs.filter((_: any, j: number) => j !== i) })}><Trash2 className="h-4 w-4" /></Button>}
            </div>
          ))}
          <Button size="sm" variant="outline" onClick={() => setEdit({ ...edit, slabs: [...edit.slabs, { upTo: "", rate: "" }] })}>+ Slab</Button>
        </div>}
      </Modal>
    </Card>
  );
}
