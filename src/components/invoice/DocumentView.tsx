"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Printer, MessageCircle, Download, Send } from "lucide-react";
import { Button, Field, Input, Modal, Select, useToast } from "@/components/ui";
import { InvoiceDocument, type Biz } from "./InvoiceDocument";
import { templateById, PAPER_CSS, INVOICE_TEMPLATES } from "./templates";
import { elementToPdf, printElement } from "@/lib/pdf";
import { api } from "@/lib/client";

type Props = {
  doc: Parameters<typeof InvoiceDocument>[0]["doc"];
  biz: Biz;
  template: number;
  whatsappUrl?: string;
  phone?: string;
  autoAction?: "print" | "whatsapp" | "both" | null;
  onDone?: (action: string) => void;
  allowTemplateSwitch?: boolean;
  compactActions?: boolean;
  /** Store's laser + thermal templates: shows a Laser / Thermal switch so either printer can be used */
  printers?: { laser: number; thermal: number };
};

/** Scaled live preview + Print / WhatsApp / PDF actions */
export function DocumentView({ doc, biz, template, whatsappUrl, phone, autoAction, onDone, allowTemplateSwitch, compactActions, printers }: Props) {
  const [tpl, setTpl] = useState(template);
  const t = templateById(tpl);
  const wrapRef = useRef<HTMLDivElement>(null);
  const docRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [height, setHeight] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [askPhone, setAskPhone] = useState(false);
  const [waPhone, setWaPhone] = useState(phone || "");
  const { toast } = useToast();
  const ran = useRef(false);

  useEffect(() => setTpl(template), [template]);
  useLayoutEffect(() => {
    const fit = () => {
      const el = docRef.current?.firstElementChild as HTMLElement | null;
      const wrap = wrapRef.current;
      if (!el || !wrap) return;
      const s = Math.min(1, wrap.clientWidth / el.offsetWidth);
      setScale(s); setHeight(el.offsetHeight * s);
    };
    fit();
    const ro = new ResizeObserver(fit);
    if (wrapRef.current) ro.observe(wrapRef.current);
    if (docRef.current) ro.observe(docRef.current);
    return () => ro.disconnect();
  }, [tpl, doc]);

  const el = () => docRef.current?.firstElementChild as HTMLElement;
  const print = () => { printElement(el(), PAPER_CSS[t.paper], { thermal: t.printer === "thermal" }); onDone?.("print"); };

  async function sendWhatsApp(to = waPhone) {
    if (!whatsappUrl) return;
    if (!to || to.replace(/\D/g, "").length < 10) { setAskPhone(true); return; }
    setBusy("wa");
    try {
      const pdf = await elementToPdf(el(), t.paper);
      const fd = new FormData();
      fd.append("file", pdf, `${doc.number.replace(/\//g, "-")}.pdf`);
      fd.append("phone", to);
      await api(whatsappUrl, { form: fd });
      toast("Sent on WhatsApp ✓");
      setAskPhone(false);
      onDone?.("whatsapp");
    } catch (e) { toast((e as Error).message, "error"); }
    finally { setBusy(null); }
  }

  async function download() {
    setBusy("pdf");
    try {
      const pdf = await elementToPdf(el(), t.paper);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(pdf);
      a.download = `${doc.number.replace(/\//g, "-")}.pdf`;
      a.click();
    } catch (e) { toast((e as Error).message, "error"); }
    finally { setBusy(null); }
  }

  useEffect(() => {
    if (!autoAction || ran.current || !height) return;
    ran.current = true;
    const go = async () => {
      if (autoAction === "whatsapp" || autoAction === "both") await sendWhatsApp(phone);
      if (autoAction === "print" || autoAction === "both") print();
    };
    setTimeout(go, 300);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div>
      <div className="no-print mb-3 flex flex-wrap items-center gap-2">
        <Button onClick={print} icon={<Printer className="h-4 w-4" />} className={compactActions ? "flex-1 sm:flex-none" : ""}>Print</Button>
        {whatsappUrl && <Button variant="outline" onClick={() => sendWhatsApp()} loading={busy === "wa"} icon={<MessageCircle className="h-4 w-4 text-emerald-600" />} className={compactActions ? "flex-1 sm:flex-none" : ""}>WhatsApp</Button>}
        {whatsappUrl && !compactActions && <Button variant="outline" onClick={async () => { await sendWhatsApp(); print(); }} loading={busy === "both"} icon={<Send className="h-4 w-4" />}>Print + WhatsApp</Button>}
        <Button variant="ghost" onClick={download} loading={busy === "pdf"} icon={<Download className="h-4 w-4" />}>PDF</Button>
        {printers && !allowTemplateSwitch && (
          <div className="ml-auto inline-flex rounded-xl bg-cream-200 p-1 text-sm" role="group" aria-label="Printer">
            {(["laser", "thermal"] as const).map((p) => (
              <button key={p} type="button" onClick={() => setTpl(printers[p])} aria-pressed={t.printer === p}
                className={`rounded-lg px-3 py-1.5 font-medium transition ${t.printer === p ? "bg-white text-brand-800 shadow-sm" : "text-ink-600"}`}>{p === "laser" ? "A4 / Laser" : "Thermal"}</button>
            ))}
          </div>
        )}
        {allowTemplateSwitch && (
          <Select value={tpl} onChange={(e) => setTpl(Number(e.target.value))} className="ml-auto h-9 w-auto py-1.5 text-sm">
            {INVOICE_TEMPLATES.map((x) => <option key={x.id} value={x.id}>{x.id}. {x.name}</option>)}
          </Select>
        )}
      </div>
      <div ref={wrapRef} className="w-full overflow-hidden rounded-xl bg-cream-200/60 p-0 sm:p-0" style={{ height: height || undefined }}>
        <div ref={docRef} style={{ transform: `scale(${scale})`, transformOrigin: "top left", width: "fit-content" }} className="shadow-soft">
          <InvoiceDocument doc={doc} biz={biz} template={tpl} />
        </div>
      </div>
      <Modal open={askPhone} onClose={() => setAskPhone(false)} title="Send on WhatsApp" size="sm"
        footer={<><Button variant="ghost" onClick={() => setAskPhone(false)}>Cancel</Button><Button loading={busy === "wa"} onClick={() => sendWhatsApp(waPhone)} icon={<MessageCircle className="h-4 w-4" />}>Send</Button></>}>
        <Field label="Customer WhatsApp number"><Input inputMode="tel" autoFocus value={waPhone} onChange={(e) => setWaPhone(e.target.value)} placeholder="10-digit mobile" /></Field>
      </Modal>
    </div>
  );
}

export type { Props as DocumentViewProps };
