"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { SlidersHorizontal, Download } from "lucide-react";
import { Badge, Button, Card, DataTable, Field, Input, Loading, Modal, PageHeader, SearchInput, Segmented, Select, useDebounced, useToast } from "@/components/ui";
import { useSession } from "@/components/session";
import { api, useApi, qs, downloadCsv } from "@/lib/client";
import { fmtDate, inr } from "@/lib/format";

const KIND: Record<string, string> = { purchase: "Purchase", purchase_edit: "Purchase edit", sale: "Sale", sale_edit: "Sale edit", sale_cancel: "Sale cancelled", return: "Return", transfer_in: "Transfer in", transfer_out: "Transfer out", adjustment: "Adjustment", opening: "Opening" };
const attrs = (o: any) => Object.entries(o || {}).filter(([k, v]) => v && k !== "colorCode").map(([, v]) => v).join(" · ");

function Inner() {
  const sp = useSearchParams();
  const [tab, setTab] = useState<"stock" | "low" | "ledger">((sp.get("tab") as any) || "stock");
  const { locations, activeLoc, user } = useSession();
  const [loc, setLoc] = useState(user.role === "operator" ? activeLoc?._id || "" : "");
  return (
    <div>
      <PageHeader title="Stock" subtitle="Outlet-wise and godown inventory"
        actions={<Segmented value={tab} onChange={setTab} options={[{ value: "stock", label: "Stock" }, { value: "low", label: "Low stock" }, { value: "ledger", label: "Movements" }]} />} />
      <div className="mb-3 max-w-xs">
        <Select value={loc} onChange={(e) => setLoc(e.target.value)}>
          {user.role !== "operator" && <option value="">All locations</option>}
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
  const { can, locations } = useSession();
  const [q, setQ] = useState("");
  const [inStock, setInStock] = useState(true);
  const dq = useDebounced(q);
  const { data, mutate } = useApi<any>(`/api/stock${qs({ location: loc, q: dq, inStock })}`);
  const [adj, setAdj] = useState<any>(null);
  const { toast } = useToast();
  async function saveAdj() {
    try { const r = await api("/api/stock/adjust", { body: { location: adj.location._id, variant: adj.variant, setTo: Number(adj.setTo), note: adj.note } }); toast(`Adjusted by ${r.change}`); setAdj(null); mutate(); }
    catch (e) { toast((e as Error).message, "error"); }
  }
  return (
    <Card padded={false}>
      <div className="flex flex-wrap items-center gap-2 border-b border-cream-200 p-3">
        <SearchInput className="min-w-[220px] flex-1" value={q} onChange={setQ} placeholder="Product, article no. or barcode" />
        <Select className="w-auto" value={inStock ? "1" : ""} onChange={(e) => setInStock(!!e.target.value)}><option value="1">In stock only</option><option value="">Include zero</option></Select>
        {data && <Button variant="outline" icon={<Download className="h-4 w-4" />} onClick={() => downloadCsv("stock.csv", [["Location", "Product", "Variant", "Barcode", "Qty", "MRP", "Retail", "Cost"], ...data.items.map((i: any) => [i.location?.name, i.name, attrs(i.attrs), i.barcode, i.qty, i.mrp, i.retailPrice, i.costPrice])])}>CSV</Button>}
      </div>
      {data?.value !== undefined && <div className="border-b border-cream-200 px-4 py-2 text-sm text-ink-500">Stock value at cost (shown rows): <b className="text-ink-900">{inr(data.value)}</b></div>}
      {!data ? <Loading /> : (
        <DataTable rows={data.items} rowKey={(r: any) => r._id}
          columns={[
            { key: "n", header: "Product", cell: (r: any) => <div><div className="font-medium">{r.name}</div><div className="text-xs text-ink-500">{[attrs(r.attrs), r.barcode].filter(Boolean).join(" · ")}</div></div> },
            { key: "c", header: "Category", cell: (r: any) => r.category },
            { key: "l", header: "Location", cell: (r: any) => r.location?.name },
            { key: "p", header: "Retail", className: "text-right", cell: (r: any) => inr(r.retailPrice) },
            { key: "q", header: "Qty", className: "text-right", cell: (r: any) => <Badge tone={r.qty <= 0 ? "red" : r.qty <= r.reorderLevel ? "amber" : "green"}>{r.qty}</Badge> },
            ...(can("inventory.adjust") ? [{ key: "a", header: "", cell: (r: any) => <Button size="sm" variant="ghost" icon={<SlidersHorizontal className="h-4 w-4" />} onClick={() => setAdj({ ...r, setTo: String(r.qty), note: "" })}>Adjust</Button> }] : []),
          ]}
          mobile={(r: any) => <div className="flex justify-between gap-2" onClick={() => can("inventory.adjust") && setAdj({ ...r, setTo: String(r.qty), note: "" })}><div className="min-w-0"><div className="truncate font-medium">{r.name}</div><div className="truncate text-xs text-ink-500">{attrs(r.attrs)} · {r.location?.name}</div></div><Badge tone={r.qty <= 0 ? "red" : r.qty <= r.reorderLevel ? "amber" : "green"}>{r.qty}</Badge></div>} />
      )}
      <Modal open={!!adj} onClose={() => setAdj(null)} title="Adjust stock" size="sm" footer={<><Button variant="ghost" onClick={() => setAdj(null)}>Cancel</Button><Button onClick={saveAdj}>Save</Button></>}>
        {adj && <div className="space-y-3">
          <p className="text-sm"><b>{adj.name}</b> {attrs(adj.attrs)}<br /><span className="text-ink-500">{adj.location?.name} · current {adj.qty}</span></p>
          <Field label="Actual quantity"><Input inputMode="numeric" value={adj.setTo} onChange={(e) => setAdj({ ...adj, setTo: e.target.value })} /></Field>
          <Field label="Reason" required><Input value={adj.note} onChange={(e) => setAdj({ ...adj, note: e.target.value })} placeholder="Damaged, physical count, found…" /></Field>
        </div>}
      </Modal>
      {locations.length === 0 && null}
    </Card>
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
