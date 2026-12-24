"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Package, Pencil } from "lucide-react";
import { Badge, Button, Card, DataTable, Empty, Loading, PageHeader, Pager, SearchInput, Select, useDebounced } from "@/components/ui";
import { useSession } from "@/components/session";
import { useApi, qs } from "@/lib/client";
import { inr } from "@/lib/format";

export default function ProductsPage() {
  const { can } = useSession();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [page, setPage] = useState(1);
  const [active, setActive] = useState("");
  const dq = useDebounced(q);
  const { data: cats } = useApi<any>("/api/categories");
  const { data } = useApi<any>(`/api/products${qs({ q: dq, category: cat, page, active })}`);
  const attrs = (o: any) => Object.entries(o || {}).filter(([k, v]) => v && k !== "colorCode").map(([, v]) => v).join(" · ");
  return (
    <div>
      <PageHeader title="Products" subtitle="Catalogue with variants, barcodes and pricing" actions={can("products.manage") && <Link href="/products/new"><Button icon={<Plus className="h-4 w-4" />}>Add product</Button></Link>} />
      <Card padded={false}>
        <div className="grid gap-2 border-b border-cream-200 p-3 sm:grid-cols-[2fr_1fr_1fr]">
          <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Name, article no., brand or barcode" />
          <Select value={cat} onChange={(e) => { setCat(e.target.value); setPage(1); }}>
            <option value="">All categories</option>
            {cats?.categories.filter((c: any) => !c.parent).map((c: any) => (
              [<option key={c._id} value={c._id}>{c.name}</option>, ...cats.categories.filter((s: any) => s.parent === c._id).map((s: any) => <option key={s._id} value={s._id}>&nbsp;&nbsp;↳ {s.name}</option>)]
            ))}
          </Select>
          <Select value={active} onChange={(e) => setActive(e.target.value)}><option value="">Active only</option><option value="all">Include inactive</option></Select>
        </div>
        {!data ? <Loading /> : (
          <>
            <DataTable rows={data.products} rowKey={(r: any) => r._id} onRowClick={(r: any) => router.push(`/products/${r._id}`)}
              empty={<Empty icon={<Package className="h-7 w-7" />} title="No products" text="Add products here or while entering a purchase." />}
              columns={[
                { key: "n", header: "Product", cell: (r: any) => <div><div className="font-medium">{r.name}</div><div className="text-xs text-ink-500">{[r.articleNo, r.brand, attrs(r.attrs)].filter(Boolean).join(" · ")}</div></div> },
                { key: "c", header: "Category", cell: (r: any) => <div>{r.category?.name}{r.subcategory && <div className="text-xs text-ink-500">{r.subcategory.name}</div>}</div> },
                { key: "v", header: "Variants", cell: (r: any) => <div className="flex max-w-xs flex-wrap gap-1">{r.variants.slice(0, 4).map((v: any) => <Badge key={v._id} tone="gray">{attrs(v.attrs) || v.barcode}</Badge>)}{r.variants.length > 4 && <Badge>+{r.variants.length - 4}</Badge>}</div> },
                { key: "p", header: "Price", className: "text-right", cell: (r: any) => { const ps = r.variants.map((v: any) => v.retailPrice); const mn = Math.min(...ps), mx = Math.max(...ps); return mn === mx ? inr(mn) : `${inr(mn)} – ${inr(mx)}`; } },
                { key: "s", header: "Stock", className: "text-right", cell: (r: any) => <Badge tone={r.stock <= (r.reorderLevel || 0) ? (r.stock <= 0 ? "red" : "amber") : "green"}>{r.stock}</Badge> },
                { key: "a", header: "", cell: (r: any) => <div className="flex gap-1">{r.branded && <Badge tone="blue">Branded</Badge>}{!r.active && <Badge tone="red">Inactive</Badge>}</div> },
                ...(can("products.manage") ? [{ key: "e", header: "", cell: (r: any) => <Link href={`/products/${r._id}`} onClick={(e) => e.stopPropagation()}><Button size="sm" variant="outline" icon={<Pencil className="h-3.5 w-3.5" />}>Edit</Button></Link> }] : []),
              ]}
              mobile={(r: any) => (
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0"><div className="truncate font-medium">{r.name}</div><div className="truncate text-xs text-ink-500">{r.category?.name} · {r.variants.length} variant(s)</div></div>
                  <div className="flex items-center gap-2">
                    <div className="text-right"><div className="font-semibold">{inr(r.variants[0]?.retailPrice)}</div><div className="text-xs text-ink-500">Stock {r.stock}</div></div>
                    {can("products.manage") && <span className="rounded-lg border border-cream-300 p-2 text-brand-700" aria-label="Edit"><Pencil className="h-4 w-4" /></span>}
                  </div>
                </div>
              )} />
            <Pager page={page} total={data.total} limit={data.limit} onPage={setPage} />
          </>
        )}
      </Card>
    </div>
  );
}
