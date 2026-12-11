"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import { Plus, Truck } from "lucide-react";
import { Button, Card, DataTable, Empty, Loading, PageHeader, SearchInput, useDebounced } from "@/components/ui";
import { SupplierModal } from "@/components/SupplierForm";
import { useApi } from "@/lib/client";

export default function SuppliersPage() {
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const { data, mutate } = useApi<any>(`/api/suppliers?q=${encodeURIComponent(dq)}`);
  const [edit, setEdit] = useState<any>(null);
  return (
    <div>
      <PageHeader title="Suppliers" actions={<Button icon={<Plus className="h-4 w-4" />} onClick={() => setEdit({})}>Add supplier</Button>} />
      <Card padded={false}>
        <div className="border-b border-cream-200 p-3"><SearchInput value={q} onChange={setQ} placeholder="Name, phone or GSTIN" /></div>
        {!data ? <Loading /> : (
          <DataTable rows={data.suppliers} rowKey={(r: any) => r._id} onRowClick={setEdit} empty={<Empty icon={<Truck className="h-7 w-7" />} title="No suppliers" />}
            columns={[
              { key: "n", header: "Name", cell: (r: any) => <div><div className="font-medium">{r.name}</div><div className="text-xs text-ink-500">{r.contactPerson}</div></div> },
              { key: "p", header: "Phone", cell: (r: any) => r.phone },
              { key: "g", header: "GSTIN", cell: (r: any) => r.gstin },
              { key: "a", header: "Address", cell: (r: any) => <span className="text-xs">{r.address}</span> },
            ]}
            mobile={(r: any) => <div><div className="font-medium">{r.name}</div><div className="text-xs text-ink-500">{[r.phone, r.gstin].filter(Boolean).join(" · ")}</div></div>} />
        )}
      </Card>
      {edit && <SupplierModal value={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); mutate(); }} />}
    </div>
  );
}
