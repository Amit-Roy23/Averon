"use client";
import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Card, Loading, PageHeader } from "@/components/ui";
import { ProductForm } from "@/components/ProductForm";

function Inner() {
  const router = useRouter();
  const sp = useSearchParams();
  return (
    <div>
      <PageHeader back="/products" title="Add product" subtitle="Attributes come from the category set up by the admin" />
      <Card><ProductForm defaultBarcode={sp.get("barcode") || undefined} onSaved={(p) => router.push(`/products/${p._id}`)} /></Card>
    </div>
  );
}
export default function NewProduct() { return <Suspense fallback={<Loading />}><Inner /></Suspense>; }
