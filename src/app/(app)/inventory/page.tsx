"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { SlidersHorizontal, Download } from "lucide-react";
import { clsx } from "clsx";
import { Badge, Button, Card, DataTable, Empty, Field, Input, Loading, Modal, PageHeader, Pager, SearchInput, Segmented, Select, useDebounced, useToast } from "@/components/ui";
import { useSession } from "@/components/session";
import { api, useApi, qs, downloadCsv } from "@/lib/client";
import { fmtDate, inr } from "@/lib/format";

const KIND: Record<string, string> = { purchase: "Purchase", purchase_edit: "Purchase edit", sale: "Sale", sale_edit: "Sale edit", sale_cancel: "Sale cancelled", return: "Return", transfer_in: "Transfer in", transfer_out: "Transfer out", adjustment: "Adjustment", opening: "Opening" };
const attrs = (o: any) => Object.entries(o || {}).filter(([k, v]) => v && k !== "colorCode").map(([, v]) => v).join(" · ");

function Inner() {
  const sp = useSearchParams();
  const [tab, setTab] = useState<"stock" | "low" | "ledger">((sp.get("tab") as any) || "stock");
  const { locations, activeLoc, user } = useSession();
  const [loc, setLoc] = useState("");
  return (
    <div>
      <PageHeader title="Stock" subtitle="Item-wise stock for every outlet and godown, by category"
        actions={<Segmented value={tab} onChange={setTab} options={[{ value: "stock", label: "Stock" }, { value: "low", label: "Low stock" }, { value: "ledger", label: "Movements" }]} />} />
      <div className="mb-3 max-w-xs">
        <Select value={loc} onChange={(e) => setLoc(e.target.value)}>
          <option value="">All outlets &amp; godowns</option>
          {locations.map((l) => <option key={l._id} value={l._id}>{l.name} ({l.type})</option>)}
        </Select>
      </div>
      {tab === "stock" && <StockTab loc={loc} />}
      {tab === "low" && <LowTab loc={loc} />}
      {tab === "ledger" && <LedgerTab loc={loc} product={sp.get("product") || ""} />}
    </div>
  );
}

function StockTab({ loc }: { loc: string }) {
  const { can } = useSession();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [open, setOpen] = useState<string>("");
  const [inStock, setInStock] = useState(false);
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  const { data, mutate } = useApi<any>(`/api/stock/matrix${qs({ location: loc, q: dq, category: cat, inStock: inStock ? 1 : undefined, page })}`);
  const [adj, setAdj] = useState<any>(null);
  const { toast } = useToast();
  async function saveAdj() {
    try { const r = await api("/api/stock/adjust", { body: { location: adj.location._id, variant: adj.variant, setTo: Number(adj.setTo), note: adj.note } }); toast(`Adjusted by ${r.change}`); setAdj(null); mutate(); }
    catch (e) { toast((e as Error).message, "error"); }
  }
  const locs: any[] = data?.locations || [];
  const summary: any[] = data?.summary || [];
  const pieces = summary.reduce((a, c) => a + c.pieces, 0);
  const pick = (id: string) => { setCat(id); setPage(1); };
  const tone = (q: number, r: any) => (q <= 0 ? "red" : q <= r.reorderLevel ? "amber" : "green");
  const openAdj = (r: any, l: any) => can("inventory.adjust") && setAdj({ ...r, location: l, current: r.qty[l._id] || 0, setTo: String(r.qty[l._id] || 0), note: "" });
  const catLabel = (r: any) => [r.category, r.subcategory].filter(Boolean).join(" › ");

  return (
    <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
      {/* category › sub-category tree */}
      <Card padded={false} className="self-start">
        <div className="border-b border-cream-200 px-4 py-3 text-sm font-semibold">Category-wise stock</div>
        <div className="flex gap-1.5 overflow-x-auto p-2 lg:block lg:space-y-0.5 lg:overflow-visible">
          <CatBtn active={!cat} onClick={() => pick("")} label="All categories" pieces={pieces} />
          {summary.map((c) => (
            <div key={c._id} className="contents lg:block">
              <CatBtn active={cat === c._id} onClick={() => { pick(c._id); setOpen(open === c._id ? "" : c._id); }} label={c.name} pieces={c.pieces} items={c.items} />
              {(open === c._id || c.subs.some((x: any) => x._id === cat)) && c.subs.filter((x: any) => x._id).map((x: any) => (
                <CatBtn key={x._id} sub active={cat === x._id} onClick={() => pick(x._id)} label={x.name} pieces={x.pieces} items={x.items} />
              ))}
            </div>
          ))}
        </div>
      </Card>

      <Card padded={false} className="min-w-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-cream-200 p-3">
          <SearchInput className="min-w-[200px] flex-1" value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Product, article no. or barcode" />
          <Select className="w-auto" value={inStock ? "1" : ""} onChange={(e) => { setInStock(!!e.target.value); setPage(1); }}><option value="">All items (incl. new / zero)</option><option value="1">In stock only</option></Select>
          {data && <Button variant="outline" icon={<Download className="h-4 w-4" />} onClick={() => downloadCsv("stock.csv", [["Product", "Variant", "Barcode", "Category", "Sub-category", ...locs.map((l) => l.name), "Total", "MRP", "Retail"], ...data.rows.map((r: any) => [r.name, attrs(r.attrs), r.barcode, r.category, r.subcategory, ...locs.map((l) => r.qty[l._id] || 0), r.total, r.mrp, r.retailPrice])])}>CSV</Button>}
        </div>
        {!data ? <Loading /> : (
          <>
            <DataTable rows={data.rows} rowKey={(r: any) => r.variant}
              empty={<Empty title="No items" text={cat ? "No products in this category yet." : "Add products to see them here."} />}
              columns={[
                { key: "n", header: "Item", cell: (r: any) => <div className="min-w-[180px]"><div className="flex items-center gap-1.5 font-medium">{r.name}{r.isNew && <Badge tone="gold">New</Badge>}</div><div className="text-xs text-ink-500">{[attrs(r.attrs), r.barcode].filter(Boolean).join(" · ")}</div></div> },
                { key: "c", header: "Category", cell: (r: any) => <span className="text-xs">{catLabel(r)}</span> },
                ...locs.map((l) => ({ key: l._id, header: <span title={l.name}>{l.code}<span className="block text-[10px] font-normal normal-case text-ink-400">{l.type === "godown" ? "Godown" : "Store"}</span></span>, className: "text-right",
                  cell: (r: any) => { const n = r.qty[l._id] || 0; return <button disabled={!can("inventory.adjust")} onClick={() => openAdj(r, l)} title={can("inventory.adjust") ? `Adjust at ${l.name}` : l.name} className="rounded-lg px-1.5 py-0.5 enabled:hover:bg-cream-200"><Badge tone={tone(n, r)}>{n}</Badge></button>; } })),
                ...(locs.length > 1 ? [{ key: "t", header: "Total", className: "text-right", cell: (r: any) => <b>{r.total}</b> }] : []),
                { key: "p", header: "Retail", className: "text-right", cell: (r: any) => inr(r.retailPrice) },
              ]}
              mobile={(r: any) => (
                <div>
                  <div className="flex justify-between gap-2">
                    <div className="min-w-0"><div className="flex items-center gap-1.5 truncate font-medium">{r.name}{r.isNew && <Badge tone="gold">New</Badge>}</div><div className="truncate text-xs text-ink-500">{[attrs(r.attrs), r.barcode].filter(Boolean).join(" · ")}</div><div className="truncate text-xs text-ink-400">{catLabel(r)}</div></div>
                    <div className="shrink-0 text-right"><div className="text-xs text-ink-500">Total</div><b>{r.total}</b></div>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {locs.map((l) => { const n = r.qty[l._id] || 0; return <button key={l._id} onClick={() => openAdj(r, l)} className="flex items-center gap-1 rounded-lg border border-cream-300 px-2 py-1 text-xs">{l.name}<Badge tone={tone(n, r)}>{n}</Badge></button>; })}
                  </div>
                </div>
              )} />
            <Pager page={page} total={data.total} limit={data.limit} onPage={setPage} />
          </>
        )}
      </Card>
      <Modal open={!!adj} onClose={() => setAdj(null)} title="Adjust stock" size="sm" footer={<><Button variant="ghost" onClick={() => setAdj(null)}>Cancel</Button><Button onClick={saveAdj}>Save</Button></>}>
        {adj && <div className="space-y-3">
          <p className="text-sm"><b>{adj.name}</b> {attrs(adj.attrs)}<br /><span className="text-ink-500">{adj.location?.name} · current {adj.current}</span></p>
          <Field label="Actual quantity"><Input inputMode="numeric" value={adj.setTo} onChange={(e) => setAdj({ ...adj, setTo: e.target.value })} /></Field>
          <Field label="Reason" required><Input value={adj.note} onChange={(e) => setAdj({ ...adj, note: e.target.value })} placeholder="Damaged, physical count, found…" /></Field>
        </div>}
      </Modal>
    </div>
  );
}

function CatBtn({ label, pieces, items, active, sub, onClick }: { label: string; pieces: number; items?: number; active: boolean; sub?: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} className={clsx("flex shrink-0 items-center justify-between gap-3 whitespace-nowrap rounded-xl px-3 py-2 text-left text-sm transition lg:w-full",
      sub && "lg:pl-7", active ? "bg-brand-700 text-white" : "bg-cream-100 text-ink-700 hover:bg-cream-200 lg:bg-transparent")}>
      <span className={clsx("truncate", !sub && "font-medium")}>{sub && <span className="mr-1 opacity-60">↳</span>}{label}</span>
      <span className={clsx("text-xs tabular-nums", active ? "text-white/80" : "text-ink-500")}>{pieces} pcs{items !== undefined ? ` · ${items}` : ""}</span>
    </button>
  );
}

function LowTab({ loc }: { loc: string }) {
  const { data } = useApi<any>(`/api/stock${qs({ low: 1, location: loc })}`);
  if (!data) return <Loading />;
  return (
    <Card padded={false}>
      <DataTable rows={data.items} rowKey={(r: any) => r.product + r.location} columns={[
        { key: "n", header: "Product", cell: (r: any) => <div><div className="font-medium">{r.name}</div><div className="text-xs text-ink-500">{r.articleNo}</div></div> },
        { key: "l", header: "Location", cell: (r: any) => r.locationName },
        { key: "q", header: "In stock", className: "text-right", cell: (r: any) => <Badge tone={r.qty <= 0 ? "red" : "amber"}>{r.qty}</Badge> },
        { key: "r", header: "Reorder level", className: "text-right", cell: (r: any) => r.reorderLevel },
      ]} mobile={(r: any) => <div className="flex justify-between"><div><div className="font-medium">{r.name}</div><div className="text-xs text-ink-500">{r.locationName}</div></div><Badge tone={r.qty <= 0 ? "red" : "amber"}>{r.qty}/{r.reorderLevel}</Badge></div>} />
    </Card>
  );
}

function LedgerTab({ loc, product }: { loc: string; product: string }) {
  const [kind, setKind] = useState("");
  const { data } = useApi<any>(`/api/stock/ledger${qs({ location: loc, product, kind })}`);
  return (
    <Card padded={false}>
      <div className="border-b border-cream-200 p-3"><Select className="max-w-xs" value={kind} onChange={(e) => setKind(e.target.value)}><option value="">All movements</option>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></div>
      {!data ? <Loading /> : (
        <DataTable rows={data.entries} rowKey={(r: any) => r._id} columns={[
          { key: "d", header: "Date", cell: (r: any) => <span className="whitespace-nowrap text-xs">{fmtDate(r.createdAt, true)}</span> },
          { key: "n", header: "Item", cell: (r: any) => <div><div className="font-medium">{r.name}</div><div className="text-xs text-ink-500">{[attrs(r.attrs), r.barcode].filter(Boolean).join(" · ")}</div></div> },
          { key: "l", header: "Location", cell: (r: any) => r.location?.name },
          { key: "k", header: "Type", cell: (r: any) => <Badge tone={r.change > 0 ? "green" : "red"}>{KIND[r.kind] || r.kind}</Badge> },
          { key: "c", header: "Change", className: "text-right", cell: (r: any) => <b className={r.change > 0 ? "text-emerald-700" : "text-red-700"}>{r.change > 0 ? "+" : ""}{r.change}</b> },
          { key: "b", header: "Balance", className: "text-right", cell: (r: any) => r.balance },
          { key: "r", header: "Ref / By", cell: (r: any) => <div className="text-xs">{r.refNo}<div className="text-ink-500">{r.user?.name}{r.note ? ` · ${r.note}` : ""}</div></div> },
        ]} mobile={(r: any) => <div className="flex justify-between gap-2"><div className="min-w-0"><div className="truncate font-medium">{r.name}</div><div className="text-xs text-ink-500">{KIND[r.kind]} · {r.refNo} · {fmtDate(r.createdAt, true)}</div></div><b className={r.change > 0 ? "text-emerald-700" : "text-red-700"}>{r.change > 0 ? "+" : ""}{r.change}</b></div>} />
      )}
    </Card>
  );
}

export default function InventoryPage() { return <Suspense fallback={<Loading />}><Inner /></Suspense>; }
