"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Printer, Save } from "lucide-react";
import { Button, Field, Input, Modal, Select, Textarea, Toggle, useToast } from "@/components/ui";
import { LotusMark } from "@/components/Logo";
import { api } from "@/lib/client";
import { inr, fmtDate } from "@/lib/format";
import { printElement } from "@/lib/pdf";

/** Label sizes: w×h in mm, and how many labels fit on one printed page */
const SIZES = {
  "100x150": { name: "Courier label 4×6 in (100 × 150 mm)", w: 100, h: 150, page: "100mm 150mm", cols: 1, rows: 1 },
  "100x75": { name: "Sticker 100 × 75 mm", w: 100, h: 75, page: "100mm 75mm", cols: 1, rows: 1 },
  "75x50": { name: "Small sticker 75 × 50 mm", w: 75, h: 50, page: "75mm 50mm", cols: 1, rows: 1 },
  "80roll": { name: "Thermal roll 80 mm", w: 80, h: 100, page: "80mm 100mm", cols: 1, rows: 1 },
  a4x4: { name: "A4 sheet · 4 labels (105 × 148 mm)", w: 105, h: 148.5, page: "A4", cols: 2, rows: 2 },
  a4x8: { name: "A4 sheet · 8 labels (105 × 74 mm)", w: 105, h: 74.25, page: "A4", cols: 2, rows: 4 },
  a5: { name: "A5 full page", w: 148, h: 210, page: "A5", cols: 1, rows: 1 },
} as const;
type SizeKey = keyof typeof SIZES;
const PREF_KEY = "averon.addressLabel";
const MM = 3.7795; // px per mm at 96dpi

type Opts = { size: SizeKey; showFrom: boolean; showInvoice: boolean; showAmount: boolean; copies: number };
const DEFAULTS: Opts = { size: "100x150", showFrom: true, showInvoice: true, showAmount: false, copies: 1 };

export function AddressLabelButton({ sale, settings, className, variant = "outline" }: { sale: any; settings: any; className?: string; variant?: "outline" | "ghost" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={variant} className={className} icon={<Printer className="h-4 w-4" />} onClick={() => setOpen(true)}>Address label</Button>
      {open && <AddressLabelModal open onClose={() => setOpen(false)} sale={sale} settings={settings} />}
    </>
  );
}

export function AddressLabelModal({ open, onClose, sale, settings }: { open: boolean; onClose: () => void; sale: any; settings: any }) {
  const { toast } = useToast();
  const c = sale.customerSnapshot || {};
  const loc = sale.location || {};
  const walkIn = !c.phone;
  const [to, setTo] = useState({ name: walkIn ? "" : c.businessName || c.name || "", attn: c.businessName && c.name !== c.businessName ? c.name : "", phone: c.phone || "", address: c.address || "" });
  const [note, setNote] = useState("");
  const [o, setO] = useState<Opts>(DEFAULTS);
  const [saving, setSaving] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    try { const p = JSON.parse(localStorage.getItem(PREF_KEY) || "{}"); setO({ ...DEFAULTS, ...p, copies: 1, size: p.size in SIZES ? p.size : DEFAULTS.size }); } catch { /* ignore */ }
  }, []);
  const set = <K extends keyof Opts>(k: K, v: Opts[K]) => setO((prev) => {
    const next = { ...prev, [k]: v };
    const { copies, ...keep } = next; void copies;
    localStorage.setItem(PREF_KEY, JSON.stringify(keep));
    return next;
  });

  const size = SIZES[o.size];
  const perPage = size.cols * size.rows;
  const sheet = perPage > 1;
  const pageW = sheet ? 210 : size.w;
  const pageH = sheet ? 297 : size.h;

  // scale the preview of one page to the available width
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const fit = () => setScale(Math.min(1, (el.clientWidth - 2) / (pageW * MM), 420 / (pageH * MM)));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [pageW, pageH]);

  const fromLines = [
    settings?.businessName || "Averon",
    loc.name && loc.name !== settings?.businessName ? loc.name : "",
    [loc.address, loc.city].filter(Boolean).join(", "),
    loc.pincode ? `PIN ${loc.pincode}` : "",
    loc.phone || settings?.phone ? `Ph: ${loc.phone || settings?.phone}` : "",
  ].filter(Boolean);

  const copies = Math.max(1, Math.min(50, Math.floor(o.copies || 1)));
  const pages = sheet ? Math.ceil(copies / perPage) : copies;
  const changedAddress = !!sale.customer && to.address.trim() !== (c.address || "").trim();

  function print() {
    if (!to.name.trim() || !to.address.trim()) { toast("Enter the receiver's name and address", "error"); return; }
    if (!sheetRef.current) return;
    // print a copy attached to <body> and hide everything else, so no blank extra labels come out
    document.querySelectorAll(".addr-print-root").forEach((e) => e.remove());
    const root = document.createElement("div");
    root.className = "addr-print-root";
    root.appendChild(sheetRef.current.cloneNode(true));
    document.body.appendChild(root);
    document.documentElement.classList.add("printing-labels");
    const done = () => { root.remove(); document.documentElement.classList.remove("printing-labels"); };
    window.addEventListener("afterprint", done, { once: true });
    printElement(root, `@page { size: ${size.page}; margin: 0 }`);
  }
  async function saveAddress() {
    setSaving(true);
    try { await api(`/api/customers/${sale.customer}/address`, { method: "PUT", body: { address: to.address } }); toast("Address saved to customer"); }
    catch (e) { toast((e as Error).message, "error"); } finally { setSaving(false); }
  }

  const label = (key: number) => (
    <div key={key} className="addr-label" style={{ width: `${size.w}mm`, height: `${size.h}mm` }}>
      <LabelBody size={o.size} to={to} note={note} fromLines={fromLines} sale={sale} opts={o} />
    </div>
  );

  return (
    <Modal open={open} onClose={onClose} title="Print address label" size="xl"
      footer={<>
        {changedAddress && <Button variant="ghost" loading={saving} icon={<Save className="h-4 w-4" />} onClick={saveAddress}>Save address to customer</Button>}
        <Button variant="outline" onClick={onClose}>Close</Button>
        <Button icon={<Printer className="h-4 w-4" />} onClick={print}>Print {copies > 1 ? `${copies} labels` : "label"}</Button>
      </>}>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Deliver to (name) *"><Input value={to.name} onChange={(e) => setTo({ ...to, name: e.target.value })} placeholder="Receiver's name" /></Field>
            <Field label="Mobile"><Input inputMode="tel" value={to.phone} onChange={(e) => setTo({ ...to, phone: e.target.value })} /></Field>
          </div>
          {to.attn !== "" && <Field label="Attention"><Input value={to.attn} onChange={(e) => setTo({ ...to, attn: e.target.value })} /></Field>}
          <Field label="Address *" hint={walkIn ? "Walk-in bill: type the delivery address" : !c.address ? "No address saved for this customer yet" : undefined}>
            <Textarea rows={4} value={to.address} onChange={(e) => setTo({ ...to, address: e.target.value })} placeholder={"House / street\nArea, City - PIN\nLandmark"} />
          </Field>
          <Field label="Note on label" hint="e.g. Handle with care · Fragile"><Input value={note} maxLength={80} onChange={(e) => setNote(e.target.value)} /></Field>
          <div className="grid gap-3 sm:grid-cols-[1fr_110px]">
            <Field label="Label size"><Select value={o.size} onChange={(e) => set("size", e.target.value as SizeKey)}>
              {Object.entries(SIZES).map(([k, s]) => <option key={k} value={k}>{s.name}</option>)}
            </Select></Field>
            <Field label="Copies"><Input inputMode="numeric" value={o.copies} onChange={(e) => set("copies", Number(e.target.value.replace(/\D/g, "")) || 1)} /></Field>
          </div>
          <div className="space-y-2.5 rounded-2xl bg-cream-100 p-3">
            <Toggle checked={o.showFrom} onChange={(v) => set("showFrom", v)} label="Show sender (From) address" />
            <Toggle checked={o.showInvoice} onChange={(v) => set("showInvoice", v)} label="Show invoice number & date" />
            <Toggle checked={o.showAmount} onChange={(v) => set("showAmount", v)} label="Show bill amount" description="For cash-on-delivery parcels" />
          </div>
        </div>
        <div className="min-w-0">
          <div className="mb-2 text-xs font-medium uppercase tracking-wider text-ink-500">Preview · {pages} page{pages > 1 ? "s" : ""}</div>
          <div ref={boxRef} className="flex justify-center overflow-hidden rounded-2xl bg-cream-200/70 p-3">
            <div style={{ width: pageW * MM * scale, height: pageH * MM * scale }}>
              <div style={{ transform: `scale(${scale})`, transformOrigin: "top left", width: `${pageW}mm` }}>
                {/* preview = first page */}
                <div className="addr-page" style={{ width: `${pageW}mm`, height: `${pageH}mm`, gridTemplateColumns: `repeat(${size.cols}, ${size.w}mm)`, gridAutoRows: `${size.h}mm` }}>
                  {Array.from({ length: sheet ? Math.min(perPage, copies) : 1 }, (_, i) => label(i))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* hidden print sheet: all pages */}
      <div className="addr-print-holder" aria-hidden>
        <div ref={sheetRef}>
          {Array.from({ length: pages }, (_, p) => (
            <div key={p} className="addr-page" style={{ width: `${pageW}mm`, height: `${pageH}mm`, gridTemplateColumns: `repeat(${size.cols}, ${size.w}mm)`, gridAutoRows: `${size.h}mm` }}>
              {Array.from({ length: sheet ? Math.min(perPage, copies - p * perPage) : 1 }, (_, i) => label(i))}
            </div>
          ))}
        </div>
      </div>
      <style>{LABEL_CSS}</style>
    </Modal>
  );
}

function LabelBody({ size, to, note, fromLines, sale, opts }: { size: SizeKey; to: { name: string; attn: string; phone: string; address: string }; note: string; fromLines: string[]; sale: any; opts: Opts }) {
  const small = size === "75x50" || size === "a4x8";
  const fs = ({ "75x50": 0.78, a4x8: 0.82, "100x75": 0.92, "80roll": 0.95, a4x4: 1.2, "100x150": 1.3, a5: 1.5 } as Record<SizeKey, number>)[size];
  return (
    <div className="addr-body" style={{ fontSize: `${11 * fs}pt`, padding: small ? "3mm" : "5mm" }}>
      <div className="addr-head">
        <span className="addr-tag">DELIVER TO</span>
        {opts.showInvoice && <span className="addr-inv">{sale.number}{!small && <> · {fmtDate(sale.createdAt)}</>}</span>}
      </div>
      <div className="addr-name">{to.name || "—"}</div>
      {to.attn && <div className="addr-attn">Attn: {to.attn}</div>}
      <div className="addr-text">{to.address}</div>
      {to.phone && <div className="addr-phone">Mobile: <b>{to.phone}</b></div>}
      {opts.showAmount && <div className="addr-amount">Bill amount: <b>{inr(sale.totals?.grandTotal || 0)}</b></div>}
      {note && <div className="addr-note">{note}</div>}
      {opts.showFrom && (
        <div className="addr-from">
          {!small && <LotusMark flat className="addr-logo" />}
          <div className="min-w-0">
            <div className="addr-from-tag">FROM</div>
            <div className="addr-from-name">{fromLines[0]}</div>
            <div className="addr-from-text">{fromLines.slice(1).join(" · ")}</div>
          </div>
        </div>
      )}
    </div>
  );
}

const LABEL_CSS = `
.addr-print-holder { position: fixed; left: -10000px; top: 0; }
.addr-page { display: grid; background: #fff; box-sizing: border-box; align-content: start; break-after: page; page-break-after: always; overflow: hidden; }
.addr-page:last-child { break-after: auto; page-break-after: auto; }
.addr-label { box-sizing: border-box; overflow: hidden; outline: 0.2mm dashed #d8cbb8; outline-offset: -0.1mm; background: #fff; }
.addr-body { box-sizing: border-box; height: 100%; display: flex; flex-direction: column; gap: 1.2mm; color: #1c1917; font-family: var(--font-sans), Arial, sans-serif; line-height: 1.3; }
.addr-head { display: flex; justify-content: space-between; align-items: center; gap: 2mm; border-bottom: 0.6mm solid #7a1430; padding-bottom: 1.2mm; }
.addr-tag { font-size: 0.72em; font-weight: 800; letter-spacing: 0.14em; color: #7a1430; }
.addr-inv { font-size: 0.72em; color: #57534e; white-space: nowrap; }
.addr-name { font-size: 1.45em; font-weight: 800; line-height: 1.15; margin-top: 0.8mm; word-break: break-word; }
.addr-attn { font-size: 0.9em; }
.addr-text { white-space: pre-line; font-size: 1.05em; word-break: break-word; }
.addr-phone, .addr-amount { font-size: 1em; }
.addr-note { margin-top: 0.5mm; align-self: flex-start; border: 0.35mm solid #1c1917; border-radius: 1mm; padding: 0.6mm 2mm; font-size: 0.82em; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; }
.addr-from { margin-top: auto; display: flex; gap: 2mm; align-items: flex-start; border-top: 0.3mm dashed #a8a29e; padding-top: 1.5mm; }
.addr-logo { width: 9mm; height: 8mm; flex-shrink: 0; }
.addr-from-tag { font-size: 0.62em; font-weight: 800; letter-spacing: 0.14em; color: #7a1430; }
.addr-from-name { font-size: 0.85em; font-weight: 700; }
.addr-from-text { font-size: 0.72em; color: #44403c; }
.addr-print-root { position: fixed; left: -10000px; top: 0; }
@media print {
  html.printing-labels body > *:not(.addr-print-root) { display: none !important; }
  html.printing-labels .addr-print-root { position: static !important; }
  .addr-label { outline: none; }
}
`;
