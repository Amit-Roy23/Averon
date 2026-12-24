"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { clsx } from "clsx";
import { Printer, Trash2, Search, ScanBarcode, Camera, Boxes } from "lucide-react";
import { Badge, Button, Card, DataTable, Empty, Field, Input, Loading, PageHeader, Pager, SearchInput, Segmented, Select, Toggle, useDebounced } from "@/components/ui";
import { CameraScanner } from "@/components/BarcodeScanner";
import { useSession } from "@/components/session";
import { api, useApi, qs } from "@/lib/client";
import { inr, fmtDate } from "@/lib/format";
import { printElement } from "@/lib/pdf";

type Label = { barcode: string; name: string; attrs: string; mrp: number; price: number; qty: number };
const attrs = (o: any) => Object.entries(o || {}).filter(([k, v]) => v && k !== "colorCode").map(([, v]) => v).join(" / ");

type Size = { w: number; h: number; cols: number; gap: number; label: string; roll: boolean };
const PRESETS: Record<string, Omit<Size, "label"> & { label: string }> = {
  "50x25": { w: 50, h: 25, cols: 1, gap: 0, roll: true, label: "Roll 50 × 25 mm (1-up)" },
  "38x25": { w: 38, h: 25, cols: 1, gap: 0, roll: true, label: "Roll 38 × 25 mm (1-up)" },
  "38x25x2": { w: 38, h: 25, cols: 2, gap: 2, roll: true, label: "Roll 38 × 25 mm (2-up)" },
  "25x15x3": { w: 25, h: 15, cols: 3, gap: 2, roll: true, label: "Roll 25 × 15 mm (3-up, jewellery tag)" },
  "a4-65": { w: 38.1, h: 21.2, cols: 5, gap: 2, roll: false, label: "A4 sheet – 65 labels (laser)" },
  "a4-24": { w: 64, h: 33.9, cols: 3, gap: 2, roll: false, label: "A4 sheet – 24 labels (laser)" },
};
const SIZE_KEY = "averon.labelSize";

function BarcodeSvg({ value, height }: { value: string; height: number }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => { import("jsbarcode").then(({ default: JsBarcode }) => { if (ref.current) JsBarcode(ref.current, value, { format: "CODE128", height, width: 1.3, fontSize: 10, margin: 0, displayValue: true }); }); }, [value, height]);
  return <svg ref={ref} style={{ maxWidth: "100%" }} />;
}

function LabelsTab({ queue }: { queue: Label[] }) {
  const sp = useSearchParams();
  const { settings } = useSession();
  const lp = settings?.labelPrinter;
  const [labels, setLabels] = useState<Label[]>([]);
  const [size, setSize] = useState("printer");
  const [showPrice, setShowPrice] = useState(true);
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const { data } = useApi<any>(dq.length >= 2 ? `/api/products?q=${encodeURIComponent(dq)}&limit=20` : null);
  const [qtyFor, setQtyFor] = useState<Record<string, string>>({});
  useEffect(() => { try { const k = localStorage.getItem(SIZE_KEY); if (k && (k === "printer" || PRESETS[k])) setSize(k); } catch { /* ignore */ } }, []);
  useEffect(() => { if (queue.length) setLabels((ls) => [...ls, ...queue]); }, [queue]);
  const merge = (ls: Label[], add: Label[]) => {
    const out = [...ls];
    for (const l of add) { const i = out.findIndex((x) => x.barcode === l.barcode); if (i >= 0) out[i] = { ...out[i], qty: out[i].qty + l.qty }; else out.push(l); }
    return out;
  };
  const addOne = (p: any, v: any) => {
    const n = Math.max(1, Number(qtyFor[v._id]) || 1);
    setLabels((ls) => merge(ls, [{ barcode: v.barcode, name: p.name, attrs: attrs(v.attrs), mrp: v.mrp, price: v.retailPrice, qty: n }]));
  };
  const sheetRef = useRef<HTMLDivElement>(null);

  const addProduct = (p: any, qtyFor?: (v: any) => number) => setLabels((ls) => merge(ls, p.variants.filter((v: any) => v.active !== false).map((v: any) => ({
    barcode: v.barcode, name: p.name, attrs: attrs(v.attrs), mrp: v.mrp, price: v.retailPrice, qty: qtyFor ? qtyFor(v) : 1,
  }))));

  useEffect(() => {
    const pid = sp.get("product");
    if (pid) api(`/api/products/${pid}`).then((r) => addProduct(r.product, (v) => Math.max(1, r.stock.filter((s: any) => s.variant === v._id).reduce((a: number, s: any) => a + s.qty, 0))));
  }, [sp]); // eslint-disable-line react-hooks/exhaustive-deps

  // fill prices for labels added without them (from purchase invoices)
  useEffect(() => {
    const missing = labels.filter((l) => !l.price && !l.mrp);
    if (!missing.length) return;
    Promise.all(missing.map((l) => api(`/api/products/lookup?barcode=${encodeURIComponent(l.barcode)}`).catch(() => null))).then((rs) => {
      setLabels((ls) => ls.map((l) => { const r = rs.find((x) => x?.variant.barcode === l.barcode); return r ? { ...l, mrp: r.variant.mrp, price: r.variant.retailPrice } : l; }));
    });
  }, [labels.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const s: Size = size === "printer"
    ? { w: lp?.width || 50, h: lp?.height || 25, cols: lp?.across || 1, gap: (lp?.across || 1) > 1 ? lp?.gap ?? 2 : 0, roll: true, label: "" }
    : PRESETS[size];
  const all = labels.flatMap((l) => Array.from({ length: Math.max(0, Math.min(500, l.qty)) }, () => l));
  const rollW = s.cols * s.w + (s.cols - 1) * s.gap;
  // Roll stickers: one page = one row of the roll, so the thermal printer advances exactly one sticker (gap sensor stays in sync)
  const pageCss = s.roll ? `@page { size: ${rollW}mm ${s.h}mm; margin: 0 }` : "@page { size: A4; margin: 10mm 6mm }";
  const rows: Label[][] = [];
  for (let i = 0; i < Math.min(all.length, 600); i += s.cols) rows.push(all.slice(i, i + s.cols));
  const setSizeKeep = (k: string) => { setSize(k); try { localStorage.setItem(SIZE_KEY, k); } catch { /* ignore */ } };
  const small = s.h < 20;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-end gap-2">
        <span className="text-sm text-ink-500">{s.roll ? `Thermal roll · ${s.w}×${s.h} mm${s.cols > 1 ? ` · ${s.cols}-up` : ""} · ${rows.length} rows` : "A4 sheet"}</span>
        <Button disabled={!all.length} icon={<Printer className="h-4 w-4" />} onClick={() => printElement(sheetRef.current!, pageCss, { thermal: s.roll })}>Print {all.length} stickers</Button>
      </div>
      <div className="grid gap-5 lg:grid-cols-[400px_1fr]">
        <div className="space-y-4">
          <PurchasePicker initial={sp.get("purchase")} onAdd={(ls) => setLabels((cur) => merge(cur, ls))} />
          <Card title="Add items (each variant separately)">
            <SearchInput value={q} onChange={setQ} placeholder="Search product or barcode" />
            {data && (
              <div className="mt-2 max-h-[26rem] space-y-2 overflow-y-auto">
                {!data.products.length && <p className="px-1 py-3 text-sm text-ink-500">No products found</p>}
                {data.products.map((p: any) => (
                  <div key={p._id} className="rounded-2xl border border-cream-300 p-2">
                    <div className="flex items-center justify-between gap-2 px-1 pb-1">
                      <span className="min-w-0 truncate text-sm font-semibold">{p.name}</span>
                      {p.variants.length > 1 && <button className="shrink-0 text-xs font-medium text-brand-700 hover:underline" onClick={() => { addProduct(p); setQ(""); }}>Add all {p.variants.length}</button>}
                    </div>
                    {p.variants.filter((v: any) => v.active !== false).map((v: any) => (
                      <div key={v._id} className="flex items-center gap-2 rounded-xl px-1 py-1.5 hover:bg-cream-100">
                        <div className="min-w-0 flex-1"><div className="truncate text-sm">{attrs(v.attrs) || "Standard"}</div><div className="text-xs text-ink-500">{v.barcode} · {inr(v.retailPrice)} · stock {v.stock}</div></div>
                        <Input className="h-9 w-14 py-1 text-center" inputMode="numeric" placeholder="1" value={qtyFor[v._id] || ""} onChange={(e) => setQtyFor({ ...qtyFor, [v._id]: e.target.value.replace(/\D/g, "") })} />
                        <Button size="sm" variant="outline" onClick={() => addOne(p, v)}>Add</Button>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </Card>
          <Card title="Sticker size">
            <div className="space-y-3">
              <Field label="Printer / roll" hint={size === "printer" ? "Change the roll size in Settings → Sticker printer" : undefined}>
                <Select value={size} onChange={(e) => setSizeKeep(e.target.value)}>
                  <option value="printer">Sticker printer roll ({lp?.width || 50} × {lp?.height || 25} mm{(lp?.across || 1) > 1 ? `, ${lp?.across}-up` : ""}) – from Settings</option>
                  {Object.entries(PRESETS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </Select>
              </Field>
              <Toggle checked={showPrice} onChange={setShowPrice} label="Print MRP" />
            </div>
          </Card>
          <Card title={`Queue (${labels.length} items · ${all.length} stickers)`} padded={false} actions={labels.length > 0 && <button className="text-xs text-red-700 hover:underline" onClick={() => setLabels([])}>Clear</button>}>
            {!labels.length ? <Empty icon={<Search className="h-7 w-7" />} title="No stickers queued" text="Pick a purchase invoice above or search items." /> : (
              <ul className="max-h-[28rem] divide-y divide-cream-200 overflow-y-auto">{labels.map((l, i) => (
                <li key={i} className="flex items-center justify-between gap-2 px-4 py-2 text-sm">
                  <span className="min-w-0"><span className="block truncate">{l.name}</span><span className="text-xs text-ink-500">{l.attrs ? `${l.attrs} · ` : ""}{l.barcode}{l.mrp ? ` · MRP ${inr(l.mrp)}` : ""}</span></span>
                  <span className="flex items-center gap-1"><Input className="h-9 w-16 py-1 text-center" inputMode="numeric" value={l.qty} onChange={(e) => setLabels(labels.map((x, j) => (j === i ? { ...x, qty: Number(e.target.value.replace(/\D/g, "")) || 0 } : x)))} aria-label="Sticker count" />
                    <button onClick={() => setLabels(labels.filter((_, j) => j !== i))} className="p-1 text-ink-400 hover:text-red-600" aria-label="Remove"><Trash2 className="h-4 w-4" /></button></span>
                </li>
              ))}</ul>
            )}
          </Card>
        </div>
        <Card title="Preview">
          <div className="overflow-auto">
            <div ref={sheetRef} style={{ background: "#fff", width: s.roll ? `${rollW}mm` : undefined }}>
              {s.roll ? rows.map((row, r) => (
                <div key={r} style={{ display: "flex", gap: `${s.gap}mm`, width: `${rollW}mm`, height: `${s.h}mm`, breakAfter: r < rows.length - 1 ? "page" : "auto", pageBreakAfter: r < rows.length - 1 ? "always" : "auto", overflow: "hidden" }}>
                  {row.map((l, i) => <Sticker key={i} l={l} s={s} small={small} showPrice={showPrice} biz={settings?.businessName} />)}
                </div>
              )) : (
                <div style={{ display: "grid", gridTemplateColumns: `repeat(${s.cols}, ${s.w}mm)`, gap: `0 ${s.gap}mm` }}>
                  {all.slice(0, 600).map((l, i) => <Sticker key={i} l={l} s={s} small={small} showPrice={showPrice} biz={settings?.businessName} />)}
                </div>
              )}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

function Sticker({ l, s, small, showPrice, biz }: { l: Label; s: Size; small: boolean; showPrice: boolean; biz?: string }) {
  return (
    <div className="sticker" style={{ width: `${s.w}mm`, height: `${s.h}mm`, padding: "1mm 1.2mm", overflow: "hidden", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", fontFamily: "Arial", color: "#000", flex: "none", outline: "1px dashed #eee", outlineOffset: -1, boxSizing: "border-box" }}>
      {!small && <div style={{ fontSize: 7, fontWeight: 700, letterSpacing: 1, lineHeight: 1.1 }}>{(biz || "AVERON").toUpperCase()}</div>}
      <div style={{ fontSize: small ? 5.5 : 7, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "100%", lineHeight: 1.15 }}>{l.name}{l.attrs ? ` · ${l.attrs}` : ""}</div>
      <BarcodeSvg value={l.barcode} height={s.h > 30 ? 34 : s.h >= 20 ? 22 : 12} />
      {showPrice && <div style={{ fontSize: small ? 6.5 : 8, fontWeight: 700, lineHeight: 1.1 }}>MRP {inr(l.mrp || l.price)} <span style={{ fontWeight: 400, fontSize: small ? 5 : 6 }}>(incl. GST)</span></div>}
    </div>
  );
}

/** Pick one or more purchase invoices, tick the items and print MRP stickers (default = purchased qty) */
function PurchasePicker({ initial, onAdd }: { initial: string | null; onAdd: (ls: Label[]) => void }) {
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const { data } = useApi<any>(`/api/purchases${qs({ q: dq, limit: 15 })}`);
  const [open, setOpen] = useState<Record<string, any>>({});
  const [pick, setPick] = useState<Record<string, { on: boolean; qty: string }>>({});
  const load = async (id: string) => {
    if (open[id]) { const n = { ...open }; delete n[id]; setOpen(n); return; }
    const r = await api(`/api/purchases/${id}`);
    setOpen((o) => ({ ...o, [id]: r.purchase }));
    setPick((pk) => { const n = { ...pk }; r.purchase.items.forEach((i: any, k: number) => { n[`${id}:${k}`] = { on: true, qty: String(i.qty) }; }); return n; });
  };
  useEffect(() => { if (initial) load(initial); }, [initial]); // eslint-disable-line react-hooks/exhaustive-deps
  const chosen = Object.entries(open).flatMap(([id, p]: [string, any]) => p.items.map((i: any, k: number) => ({ i, key: `${id}:${k}` })).filter((x: any) => pick[x.key]?.on && Number(pick[x.key].qty) > 0));
  const count = chosen.reduce((a, x) => a + Number(pick[x.key].qty), 0);
  const add = () => {
    onAdd(chosen.map(({ i, key }) => ({ barcode: i.barcode, name: i.name.replace(/\s\(.*\)$/, ""), attrs: attrs(i.attrs), mrp: i.mrp || 0, price: i.retailPrice || 0, qty: Number(pick[key].qty) })));
    setOpen({}); setPick({});
  };
  const setAll = (id: string, on: boolean) => setPick((pk) => { const n = { ...pk }; open[id].items.forEach((_: any, k: number) => { n[`${id}:${k}`] = { ...(n[`${id}:${k}`] || { qty: "1" }), on }; }); return n; });
  return (
    <Card title="From purchase invoice" actions={count > 0 && <Button size="sm" onClick={add}>Add {count} stickers</Button>}>
      <p className="mb-2 text-xs text-ink-500">For goods received without a barcode: pick one or more purchase invoices, tick the items and set how many stickers each needs.</p>
      <SearchInput value={q} onChange={setQ} placeholder="Purchase no., supplier or bill no." />
      <div className="mt-2 max-h-[24rem] space-y-1.5 overflow-y-auto">
        {!data ? <Loading /> : !data.purchases?.length ? <p className="px-1 py-2 text-sm text-ink-500">No purchase invoices</p> : data.purchases.map((p: any) => {
          const o = open[p._id];
          return (
            <div key={p._id} className={clsx("rounded-xl border", o ? "border-brand-300 bg-brand-50/30" : "border-cream-300")}>
              <button type="button" onClick={() => load(p._id)} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left" aria-expanded={!!o}>
                <span className="min-w-0"><span className="block truncate text-sm font-medium">{p.number}{p.supplierInvoiceNo ? ` · Bill ${p.supplierInvoiceNo}` : ""}</span><span className="block truncate text-xs text-ink-500">{p.supplier?.name || p.supplierName} · {fmtDate(p.invoiceDate || p.createdAt)} · {inr(p.total)}</span></span>
                <input type="checkbox" readOnly checked={!!o} className="h-4 w-4 accent-brand-700" tabIndex={-1} />
              </button>
              {o && (
                <div className="border-t border-cream-200 px-2 pb-2">
                  <div className="flex justify-end gap-3 px-1 py-1 text-xs"><button className="text-brand-700 hover:underline" onClick={() => setAll(p._id, true)}>Select all</button><button className="text-ink-500 hover:underline" onClick={() => setAll(p._id, false)}>None</button></div>
                  {o.items.map((i: any, k: number) => {
                    const key = `${p._id}:${k}`, v = pick[key] || { on: false, qty: String(i.qty) };
                    return (
                      <label key={key} className="flex items-center gap-2 rounded-lg px-1 py-1.5 hover:bg-white">
                        <input type="checkbox" className="h-4 w-4 shrink-0 accent-brand-700" checked={v.on} onChange={(e) => setPick({ ...pick, [key]: { ...v, on: e.target.checked } })} />
                        <span className="min-w-0 flex-1"><span className="block truncate text-sm">{i.name}</span><span className="text-xs text-ink-500">{i.barcode} · bought {i.qty}{i.mrp ? ` · MRP ${inr(i.mrp)}` : ""}</span></span>
                        <Input className="h-8 w-14 py-0.5 text-center" inputMode="numeric" value={v.qty} onChange={(e) => setPick({ ...pick, [key]: { on: true, qty: e.target.value.replace(/\D/g, "") } })} aria-label="Stickers" />
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function Inner() {
  const sp = useSearchParams();
  const router = useRouter();
  const { can } = useSession();
  const [tab, setTab] = useState<"track" | "list" | "labels">((sp.get("tab") as any) || (sp.get("product") || sp.get("purchase") ? "labels" : "track"));
  const [code, setCode] = useState(sp.get("code") || "");
  const [queue, setQueue] = useState<Label[]>([]);
  const track = (c: string) => { setCode(c); setTab("track"); router.replace(`/barcodes?code=${encodeURIComponent(c)}`, { scroll: false }); };
  const opts: { value: "track" | "list" | "labels"; label: string }[] = [{ value: "track", label: "Track barcode" }, { value: "list", label: "All barcodes" }];
  if (can("products.manage")) opts.push({ value: "labels", label: "Print labels" });
  return (
    <div>
      <PageHeader title="Barcode Management" subtitle="Barcode-wise product & stock tracking and label printing" actions={<Segmented value={tab} onChange={setTab} options={opts} />} />
      {tab === "track" && <TrackTab code={code} onTrack={track} onLabel={(l) => { setQueue([l]); setTab("labels"); }} />}
      {tab === "list" && <ListTab onTrack={track} />}
      {tab === "labels" && <LabelsTab queue={queue} />}
    </div>
  );
}

const KIND: Record<string, string> = { purchase: "Purchase", purchase_edit: "Purchase edit", sale: "Sale", sale_edit: "Sale edit", sale_cancel: "Sale cancelled", return: "Return", transfer_in: "Transfer in", transfer_out: "Transfer out", adjustment: "Adjustment", opening: "Opening" };

function TrackTab({ code, onTrack, onLabel }: { code: string; onTrack: (c: string) => void; onLabel: (l: Label) => void }) {
  const [input, setInput] = useState(code);
  const [camera, setCamera] = useState(false);
  const { can } = useSession();
  const { data, error, isLoading } = useApi<any>(code ? `/api/barcodes/track?code=${encodeURIComponent(code)}` : null);
  useEffect(() => setInput(code), [code]);
  const t = data?.totals || {};
  const sum = (...k: string[]) => k.reduce((a, x) => a + (t[x] || 0), 0);
  const v = data?.variant, p = data?.product;
  return (
    <div className="space-y-4">
      <Card>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (input.trim()) onTrack(input.trim()); }}>
          <div className="relative flex-1">
            <ScanBarcode className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-brand-600" />
            <input autoFocus className="input h-12 pl-11 text-base" placeholder="Scan or type a barcode and press Enter" value={input} onChange={(e) => setInput(e.target.value)} />
          </div>
          <Button type="button" variant="outline" className="h-12 w-12 px-0" onClick={() => setCamera(true)} aria-label="Scan with camera"><Camera className="h-5 w-5" /></Button>
          <Button type="submit" className="h-12">Track</Button>
        </form>
      </Card>
      <CameraScanner open={camera} onClose={() => setCamera(false)} onCode={(c) => { setCamera(false); onTrack(c); }} />
      {!code ? <Card><Empty icon={<ScanBarcode className="h-7 w-7" />} title="Track any barcode" text="See the item, its price & GST, stock at every outlet and its full history: purchases, sales, returns and transfers." /></Card>
        : isLoading ? <Loading /> : error ? <Card><Empty title="Barcode not found" text={(error as Error).message} /></Card> : data && (
        <>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <Card>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs text-ink-500">{[p.category, p.subcategory].filter(Boolean).join(" › ")}</div>
                  <h2 className="font-display text-2xl font-semibold text-brand-800">{p.name}</h2>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {Object.entries(v.attrs).filter(([k, x]) => x && k !== "colorCode").map(([k, x]) => <Badge key={k} tone="gray">{String(x)}</Badge>)}
                    {p.brand && <Badge tone="blue">{p.brand}</Badge>}
                    {!v.active || !p.active ? <Badge tone="red">Inactive</Badge> : null}
                  </div>
                  <div className="mt-1 text-xs text-ink-500">{[p.articleNo && `Article ${p.articleNo}`, p.hsn && `HSN ${p.hsn}`, p.taxClass].filter(Boolean).join(" · ")}</div>
                </div>
                <div className="rounded-xl border border-cream-300 bg-white px-3 py-2"><BarcodeSvg value={v.barcode} height={40} /></div>
              </div>
              <dl className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-6">
                {[["MRP", inr(v.mrp)], ["Retail", inr(v.retailPrice)], ["Wholesale", inr(v.wholesalePrice)], ["Discount", `${v.discountPct}%`], ["GST", `${v.gstRate}%`], ...(v.costPrice !== undefined ? [["Cost", inr(v.costPrice)]] : [])].map(([k, x]) => (
                  <div key={k} className="rounded-xl bg-cream-100 px-3 py-2"><dt className="text-[11px] uppercase tracking-wide text-ink-500">{k}</dt><dd className="font-semibold">{x}</dd></div>
                ))}
              </dl>
              {p.variants.length > 1 && (
                <div className="mt-4">
                  <div className="mb-1.5 text-xs font-medium text-ink-500">Other variants of this product</div>
                  <div className="flex flex-wrap gap-1.5">{p.variants.map((x: any) => (
                    <button key={x._id} onClick={() => onTrack(x.barcode)} className={clsx("rounded-lg border px-2.5 py-1 text-xs", x.barcode === v.barcode ? "border-brand-600 bg-brand-50 font-semibold text-brand-800" : "border-cream-300 hover:bg-cream-100")}>{attrs(x.attrs) || x.barcode}</button>
                  ))}</div>
                </div>
              )}
              <div className="mt-4 flex flex-wrap gap-2">
                <Link href={`/products/${p._id}`}><Button variant="outline" size="sm">Edit product</Button></Link>
                {can("products.manage") && <Button variant="outline" size="sm" icon={<Printer className="h-4 w-4" />} onClick={() => onLabel({ barcode: v.barcode, name: p.name, attrs: attrs(v.attrs), mrp: v.mrp, price: v.retailPrice, qty: Math.max(1, data.totalStock) })}>Print labels</Button>}
              </div>
            </Card>
            <Card title={<span className="flex items-center gap-2"><Boxes className="h-4 w-4 text-brand-600" />Outlet-wise stock</span>} actions={<span className="text-sm">Total <b>{data.totalStock}</b></span>}>
              <ul className="divide-y divide-cream-200">
                {data.stock.map((l: any) => (
                  <li key={l._id} className="flex items-center justify-between py-2 text-sm">
                    <span>{l.name} <span className="text-xs text-ink-400">{l.type === "godown" ? "Godown" : "Store"}</span></span>
                    <Badge tone={l.qty <= 0 ? "red" : l.qty <= p.reorderLevel ? "amber" : "green"}>{l.qty}</Badge>
                  </li>
                ))}
              </ul>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                {[["Purchased", sum("purchase", "purchase_edit", "opening")], ["Sold", -sum("sale", "sale_edit", "sale_cancel")], ["Returned", sum("return")], ["Transfer in", sum("transfer_in")], ["Transfer out", -sum("transfer_out")], ["Adjusted", sum("adjustment")]].map(([k, x]) => (
                  <div key={k as string} className="rounded-xl bg-cream-100 px-2 py-2"><div className="text-ink-500">{k}</div><div className="text-base font-semibold text-ink-900">{x as number}</div></div>
                ))}
              </div>
            </Card>
          </div>
          <Card title="History" padded={false}>
            <DataTable rows={data.history} rowKey={(r: any) => r._id} empty={<Empty title="No movements yet" text="Purchases, sales, returns and transfers of this barcode will show here." />}
              columns={[
                { key: "d", header: "Date", cell: (r: any) => <span className="whitespace-nowrap text-xs">{fmtDate(r.at, true)}</span> },
                { key: "k", header: "Type", cell: (r: any) => <Badge tone={r.change > 0 ? "green" : "red"}>{KIND[r.kind] || r.kind}</Badge> },
                { key: "l", header: "Location", cell: (r: any) => r.location },
                { key: "c", header: "Qty", className: "text-right", cell: (r: any) => <b className={r.change > 0 ? "text-emerald-700" : "text-red-700"}>{r.change > 0 ? "+" : ""}{r.change}</b> },
                { key: "b", header: "Balance", className: "text-right", cell: (r: any) => r.balance },
                { key: "r", header: "Reference", cell: (r: any) => r.link ? <Link className="text-brand-700 hover:underline" href={r.link}>{r.refNo || "Open"}</Link> : r.refNo },
                { key: "u", header: "By", cell: (r: any) => <span className="text-xs">{r.user}{r.note ? <span className="block text-ink-500">{r.note}</span> : null}</span> },
              ]}
              mobile={(r: any) => (
                <div className="flex justify-between gap-2">
                  <div className="min-w-0"><div className="font-medium">{KIND[r.kind] || r.kind} · {r.location}</div><div className="text-xs text-ink-500">{fmtDate(r.at, true)} · {r.link ? <Link className="text-brand-700" href={r.link}>{r.refNo}</Link> : r.refNo}</div></div>
                  <div className="text-right"><b className={r.change > 0 ? "text-emerald-700" : "text-red-700"}>{r.change > 0 ? "+" : ""}{r.change}</b><div className="text-xs text-ink-500">bal {r.balance}</div></div>
                </div>
              )} />
          </Card>
        </>
      )}
    </div>
  );
}

function ListTab({ onTrack }: { onTrack: (c: string) => void }) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  const { data: cats } = useApi<any>("/api/categories");
  const { data } = useApi<any>(`/api/stock/matrix${qs({ q: dq, category: cat, page })}`);
  const locs: any[] = data?.locations || [];
  return (
    <Card padded={false}>
      <div className="grid gap-2 border-b border-cream-200 p-3 sm:grid-cols-[2fr_1fr]">
        <SearchInput value={q} onChange={(x) => { setQ(x); setPage(1); }} placeholder="Barcode, product, article no. or brand" />
        <Select value={cat} onChange={(e) => { setCat(e.target.value); setPage(1); }}>
          <option value="">All categories</option>
          {cats?.categories.filter((c: any) => !c.parent).map((c: any) => [<option key={c._id} value={c._id}>{c.name}</option>, ...cats.categories.filter((x: any) => x.parent === c._id).map((x: any) => <option key={x._id} value={x._id}>&nbsp;&nbsp;↳ {x.name}</option>)])}
        </Select>
      </div>
      {!data ? <Loading /> : (
        <>
          <DataTable rows={data.rows} rowKey={(r: any) => r.variant} onRowClick={(r: any) => onTrack(r.barcode)}
            columns={[
              { key: "b", header: "Barcode", cell: (r: any) => <span className="font-mono text-xs">{r.barcode}</span> },
              { key: "n", header: "Item", cell: (r: any) => <div><div className="font-medium">{r.name}</div><div className="text-xs text-ink-500">{attrs(r.attrs)}</div></div> },
              { key: "c", header: "Category", cell: (r: any) => <span className="text-xs">{[r.category, r.subcategory].filter(Boolean).join(" › ")}</span> },
              { key: "p", header: "Price", className: "text-right", cell: (r: any) => <div>{inr(r.retailPrice)}<div className="text-[11px] text-ink-500">Disc {r.discountPct}% · GST {r.gstRate}%</div></div> },
              { key: "s", header: "Stock by outlet", cell: (r: any) => <div className="flex flex-wrap gap-1">{locs.map((l) => <span key={l._id} className="rounded-md bg-cream-100 px-1.5 py-0.5 text-[11px]">{l.code} <b>{r.qty[l._id] || 0}</b></span>)}</div> },
              { key: "t", header: "Total", className: "text-right", cell: (r: any) => <Badge tone={r.total <= 0 ? "red" : r.total <= r.reorderLevel ? "amber" : "green"}>{r.total}</Badge> },
            ]}
            mobile={(r: any) => (
              <div>
                <div className="flex justify-between gap-2"><div className="min-w-0"><div className="truncate font-medium">{r.name}</div><div className="truncate text-xs text-ink-500">{attrs(r.attrs)} · <span className="font-mono">{r.barcode}</span></div></div><b>{r.total}</b></div>
                <div className="mt-1.5 flex flex-wrap gap-1">{locs.map((l) => <span key={l._id} className="rounded-md bg-cream-100 px-1.5 py-0.5 text-[11px]">{l.code} <b>{r.qty[l._id] || 0}</b></span>)}</div>
              </div>
            )} />
          <Pager page={page} total={data.total} limit={data.limit} onPage={setPage} />
        </>
      )}
    </Card>
  );
}

export default function BarcodesPage() { return <Suspense fallback={<Loading />}><Inner /></Suspense>; }
