"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Printer, Trash2, Search } from "lucide-react";
import { Button, Card, Empty, Field, Input, Loading, PageHeader, SearchInput, Select, Toggle, useDebounced } from "@/components/ui";
import { useSession } from "@/components/session";
import { api, useApi } from "@/lib/client";
import { inr } from "@/lib/format";
import { printElement } from "@/lib/pdf";

type Label = { barcode: string; name: string; attrs: string; mrp: number; price: number; qty: number };
const attrs = (o: any) => Object.entries(o || {}).filter(([k, v]) => v && k !== "colorCode").map(([, v]) => v).join(" / ");

const SIZES: Record<string, { w: number; h: number; cols: number; label: string }> = {
  "50x25": { w: 50, h: 25, cols: 1, label: "50 × 25 mm (label roll)" },
  "38x25": { w: 38, h: 25, cols: 1, label: "38 × 25 mm (label roll)" },
  "a4-65": { w: 38.1, h: 21.2, cols: 5, label: "A4 sheet – 65 labels" },
  "a4-24": { w: 64, h: 33.9, cols: 3, label: "A4 sheet – 24 labels" },
};

function BarcodeSvg({ value, height }: { value: string; height: number }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => { import("jsbarcode").then(({ default: JsBarcode }) => { if (ref.current) JsBarcode(ref.current, value, { format: "CODE128", height, width: 1.3, fontSize: 10, margin: 0, displayValue: true }); }); }, [value, height]);
  return <svg ref={ref} style={{ maxWidth: "100%" }} />;
}

function Inner() {
  const sp = useSearchParams();
  const { settings } = useSession();
  const [labels, setLabels] = useState<Label[]>([]);
  const [size, setSize] = useState("50x25");
  const [showPrice, setShowPrice] = useState(true);
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const { data } = useApi<any>(dq.length >= 2 ? `/api/products?q=${encodeURIComponent(dq)}&limit=10` : null);
  const sheetRef = useRef<HTMLDivElement>(null);

  const addProduct = (p: any, qtyFor?: (v: any) => number) => setLabels((ls) => [...ls, ...p.variants.filter((v: any) => v.active !== false).map((v: any) => ({
    barcode: v.barcode, name: p.name, attrs: attrs(v.attrs), mrp: v.mrp, price: v.retailPrice, qty: qtyFor ? qtyFor(v) : 1,
  }))]);

  useEffect(() => {
    const pid = sp.get("product"), pur = sp.get("purchase");
    if (pid) api(`/api/products/${pid}`).then((r) => addProduct(r.product, (v) => Math.max(1, r.stock.filter((s: any) => s.variant === v._id).reduce((a: number, s: any) => a + s.qty, 0))));
    if (pur) api(`/api/purchases/${pur}`).then((r) => setLabels(r.purchase.items.map((i: any) => ({ barcode: i.barcode, name: i.name.replace(/\s\(.*\)$/, ""), attrs: attrs(i.attrs), mrp: 0, price: 0, qty: i.qty, _v: i.variant }))));
  }, [sp]); // eslint-disable-line react-hooks/exhaustive-deps

  // fill prices for purchase labels
  useEffect(() => {
    const missing = labels.filter((l) => !l.price);
    if (!missing.length) return;
    Promise.all(missing.map((l) => api(`/api/products/lookup?barcode=${encodeURIComponent(l.barcode)}`).catch(() => null))).then((rs) => {
      setLabels((ls) => ls.map((l) => { const r = rs.find((x) => x?.variant.barcode === l.barcode); return r ? { ...l, mrp: r.variant.mrp, price: r.variant.retailPrice } : l; }));
    });
  }, [labels.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const s = SIZES[size];
  const all = labels.flatMap((l) => Array.from({ length: Math.min(500, l.qty) }, () => l));
  const sheet = size.startsWith("a4");
  const pageCss = sheet ? "@page { size: A4; margin: 10mm 6mm }" : `@page { size: ${s.w}mm ${s.h}mm; margin: 0 }`;

  return (
    <div>
      <PageHeader title="Barcode Labels" subtitle="Print Code-128 labels for unbranded products" actions={<Button disabled={!all.length} icon={<Printer className="h-4 w-4" />} onClick={() => printElement(sheetRef.current!, pageCss)}>Print {all.length} labels</Button>} />
      <div className="grid gap-5 lg:grid-cols-[380px_1fr]">
        <div className="space-y-4">
          <Card title="Add products">
            <SearchInput value={q} onChange={setQ} placeholder="Search product or barcode" />
            {data && <ul className="mt-2 divide-y divide-cream-200">{data.products.map((p: any) => (
              <li key={p._id}><button onClick={() => { addProduct(p); setQ(""); }} className="flex w-full justify-between px-1 py-2 text-left text-sm hover:text-brand-700"><span>{p.name}</span><span className="text-ink-400">{p.variants.length} var.</span></button></li>
            ))}</ul>}
          </Card>
          <Card title="Layout">
            <div className="space-y-3">
              <Field label="Label size"><Select value={size} onChange={(e) => setSize(e.target.value)}>{Object.entries(SIZES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></Field>
              <Toggle checked={showPrice} onChange={setShowPrice} label="Show price" />
            </div>
          </Card>
          <Card title={`Queue (${labels.length})`} padded={false}>
            {!labels.length ? <Empty icon={<Search className="h-7 w-7" />} title="No labels queued" /> : (
              <ul className="divide-y divide-cream-200">{labels.map((l, i) => (
                <li key={i} className="flex items-center justify-between gap-2 px-4 py-2 text-sm">
                  <span className="min-w-0"><span className="block truncate">{l.name}</span><span className="text-xs text-ink-500">{l.attrs} · {l.barcode}</span></span>
                  <span className="flex items-center gap-1"><Input className="h-9 w-16 py-1 text-center" inputMode="numeric" value={l.qty} onChange={(e) => setLabels(labels.map((x, j) => (j === i ? { ...x, qty: Number(e.target.value) || 0 } : x)))} />
                    <button onClick={() => setLabels(labels.filter((_, j) => j !== i))} className="p-1 text-ink-400 hover:text-red-600"><Trash2 className="h-4 w-4" /></button></span>
                </li>
              ))}</ul>
            )}
          </Card>
        </div>
        <Card title="Preview">
          <div className="overflow-auto">
            <div ref={sheetRef} style={{ display: "grid", gridTemplateColumns: `repeat(${s.cols}, ${s.w}mm)`, gap: sheet ? "0 2mm" : 0, background: "#fff" }}>
              {all.slice(0, 600).map((l, i) => (
                <div key={i} style={{ width: `${s.w}mm`, height: `${s.h}mm`, padding: "1.2mm 1.5mm", overflow: "hidden", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", fontFamily: "Arial", color: "#000", breakAfter: sheet ? "auto" : "page", border: "1px dashed #eee" }}>
                  <div style={{ fontSize: 7, fontWeight: 700, letterSpacing: 1 }}>{(settings?.businessName || "AVERON").toUpperCase()}</div>
                  <div style={{ fontSize: 7, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "100%" }}>{l.name}{l.attrs ? ` · ${l.attrs}` : ""}</div>
                  <BarcodeSvg value={l.barcode} height={s.h > 30 ? 34 : 22} />
                  {showPrice && <div style={{ fontSize: 8, fontWeight: 700 }}>{l.mrp ? `MRP ${inr(l.mrp)}` : inr(l.price)}</div>}
                </div>
              ))}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

export default function BarcodesPage() { return <Suspense fallback={<Loading />}><Inner /></Suspense>; }
