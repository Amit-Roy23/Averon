"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { use } from "react";
import Link from "next/link";
import { Barcode, History } from "lucide-react";
import { Badge, Button, Card, Loading, PageHeader } from "@/components/ui";
import { ProductForm } from "@/components/ProductForm";
import { useSession } from "@/components/session";
import { useApi } from "@/lib/client";
import { inr } from "@/lib/format";

export default function ProductDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, mutate } = useApi<any>(`/api/products/${id}`);
  const { can } = useSession();
  if (!data) return <Loading />;
  const p = data.product;
  const stockByVariant = new Map<string, number>();
  data.stock.forEach((s: any) => stockByVariant.set(s.variant, (stockByVariant.get(s.variant) || 0) + s.qty));
  const initial = { ...p, variants: p.variants.map((v: any) => ({ ...v, stock: stockByVariant.get(v._id) || 0 })) };
  return (
    <div>
      <PageHeader back="/products" title={p.name} subtitle={`${p.category?.name}${p.subcategory ? ` › ${p.subcategory.name}` : ""} · GST: ${data.tax?.taxClassName} · HSN ${data.tax?.hsn || "—"}`}
        actions={<>
          <Link href={`/barcodes?product=${p._id}`}><Button variant="outline" icon={<Barcode className="h-4 w-4" />}>Print labels</Button></Link>
          <Link href={`/inventory?tab=ledger&product=${p._id}`}><Button variant="ghost" icon={<History className="h-4 w-4" />}>Stock history</Button></Link>
        </>} />
      <div className="grid gap-5 xl:grid-cols-[1fr_320px]">
        <Card title={can("products.manage") ? "Edit product" : undefined}>{can("products.manage") ? <ProductForm key={p.updatedAt} initial={initial} onSaved={() => mutate()} /> : (
          <ul className="divide-y divide-cream-200">{p.variants.map((v: any) => <li key={v._id} className="flex justify-between py-2 text-sm"><span>{v.barcode} · {Object.values(v.attrs).join(" / ")}</span><span>{inr(v.retailPrice)}</span></li>)}</ul>
        )}</Card>
        <Card title="Stock by location" padded={false}>
          {!data.stock.length ? <p className="p-5 text-sm text-ink-500">No stock yet.</p> : (
            <ul className="divide-y divide-cream-200">
              {Object.values(data.stock.reduce((acc: any, s: any) => { const k = s.location?._id; acc[k] = acc[k] || { name: s.location?.name, type: s.location?.type, qty: 0 }; acc[k].qty += s.qty; return acc; }, {})).map((l: any, i) => (
                <li key={i} className="flex items-center justify-between px-5 py-3 text-sm"><span>{l.name} <span className="text-xs text-ink-400">{l.type}</span></span><Badge tone={l.qty > (p.reorderLevel || 0) ? "green" : l.qty > 0 ? "amber" : "red"}>{l.qty}</Badge></li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
