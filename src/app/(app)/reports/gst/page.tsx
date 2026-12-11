"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import { Download } from "lucide-react";
import { Button, Card, DataTable, Input, Loading, PageHeader, Segmented, Select, Stat } from "@/components/ui";
import { useSession } from "@/components/session";
import { useApi, qs, downloadCsv } from "@/lib/client";
import { fmtDate, inr, ymd } from "@/lib/format";

const prevMonth = () => {
  const [y, m] = ymd().split("-").map(Number);
  const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1;
  const last = new Date(Date.UTC(py, pm, 0)).getUTCDate();
  return { from: `${py}-${String(pm).padStart(2, "0")}-01`, to: `${py}-${String(pm).padStart(2, "0")}-${last}` };
};

export default function GstPage() {
  const { stores } = useSession();
  const pm = prevMonth();
  const [from, setFrom] = useState(pm.from);
  const [to, setTo] = useState(pm.to);
  const [loc, setLoc] = useState(stores[0]?._id || "");
  const [tab, setTab] = useState("b2b");
  const { data } = useApi<any>(`/api/reports/gst${qs({ from, to, location: loc })}`);
  const taxCols = [
    { key: "rate", header: "Rate", className: "text-right", cell: (r: any) => `${r.rate}%` },
    { key: "tx", header: "Taxable", className: "text-right", cell: (r: any) => inr(r.taxable) },
    { key: "ig", header: "IGST", className: "text-right", cell: (r: any) => inr(r.igst) },
    { key: "cg", header: "CGST", className: "text-right", cell: (r: any) => inr(r.cgst) },
    { key: "sg", header: "SGST", className: "text-right", cell: (r: any) => inr(r.sgst) },
  ];
  const exportTab = () => {
    if (!data) return;
    const rows: Record<string, any[][]> = {
      b2b: [["GSTIN", "Receiver", "Invoice No", "Date", "Invoice Value", "Place of Supply", "Rate", "Taxable", "IGST", "CGST", "SGST"], ...data.b2b.map((r: any) => [r.gstin, r.name, r.number, ymd(new Date(r.date)), r.value, r.pos, r.rate, r.taxable, r.igst, r.cgst, r.sgst])],
      b2cl: [["Invoice No", "Date", "Invoice Value", "Place of Supply", "Rate", "Taxable", "IGST"], ...data.b2cl.map((r: any) => [r.number, ymd(new Date(r.date)), r.value, r.pos, r.rate, r.taxable, r.igst])],
      b2cs: [["Type", "Place of Supply", "Rate", "Taxable", "IGST", "CGST", "SGST"], ...data.b2cs.map((r: any) => ["OE", r.pos, r.rate, r.taxable, r.igst, r.cgst, r.sgst])],
      cdn: [["Type", "GSTIN", "Name", "Note No", "Date", "Original Invoice", "Note Value", "Rate", "Taxable", "IGST", "CGST", "SGST"], ...data.cdn.map((r: any) => [r.type, r.gstin, r.name, r.number, ymd(new Date(r.date)), r.invoice, r.value, r.rate, r.taxable, r.igst, r.cgst, r.sgst])],
      hsn: [["HSN", "UQC", "Total Qty", "Total Value", "Rate", "Taxable", "IGST", "CGST", "SGST"], ...data.hsn.map((r: any) => [r.hsn, "PCS-PIECES", r.qty, r.value, r.rate, r.taxable, r.igst, r.cgst, r.sgst])],
    };
    downloadCsv(`GSTR1-${tab}-${from}-${to}.csv`, rows[tab] || []);
  };
  return (
    <div>
      <PageHeader title="GST Reports" subtitle="GSTR-1 ready summaries per outlet GSTIN — B2B, B2C, credit notes and HSN summary" actions={<Button variant="outline" icon={<Download className="h-4 w-4" />} onClick={exportTab}>Export CSV</Button>} />
      <Card className="mb-4">
        <div className="flex flex-wrap gap-2">
          <Select className="w-auto" value={loc} onChange={(e) => setLoc(e.target.value)}><option value="">All stores</option>{stores.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}</Select>
          <Input type="date" className="w-auto" value={from} onChange={(e) => setFrom(e.target.value)} />
          <Input type="date" className="w-auto" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        {data?.locations?.length === 1 && <p className="mt-2 text-sm text-ink-500">GSTIN: <b>{data.locations[0].gstin || "not set"}</b></p>}
      </Card>
      {!data ? <Loading /> : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="B2B taxable" value={inr(data.totals.b2b.taxable)} hint={`${data.b2b.length} rows`} />
            <Stat label="B2C taxable" value={inr(data.totals.b2cs.taxable + data.totals.b2cl.taxable)} tone="gold" />
            <Stat label="Output tax" value={inr(data.totals.hsn.igst + data.totals.hsn.cgst + data.totals.hsn.sgst)} tone="blue" hint={`IGST ${inr(data.totals.hsn.igst)}`} />
            <Stat label="Credit notes" value={inr(data.totals.cdn.taxable)} tone="green" hint={`${data.docs.creditNotes} notes`} />
          </div>
          <Segmented value={tab} onChange={setTab} className="flex-wrap" options={[{ value: "b2b", label: "B2B (4A)" }, { value: "b2cl", label: "B2CL (5)" }, { value: "b2cs", label: "B2CS (7)" }, { value: "cdn", label: "Credit notes (9B)" }, { value: "hsn", label: "HSN (12)" }, { value: "docs", label: "Documents (13)" }]} />
          <Card padded={false}>
            {tab === "b2b" && <DataTable rows={data.b2b} rowKey={(r: any) => r.number + r.rate} columns={[
              { key: "g", header: "GSTIN", cell: (r: any) => <div><div className="font-mono text-xs">{r.gstin}</div><div className="text-xs text-ink-500">{r.name}</div></div> },
              { key: "n", header: "Invoice", cell: (r: any) => <div>{r.number}<div className="text-xs text-ink-500">{fmtDate(r.date)}</div></div> },
              { key: "v", header: "Value", className: "text-right", cell: (r: any) => inr(r.value) }, { key: "p", header: "POS", cell: (r: any) => r.pos }, ...taxCols]} />}
            {tab === "b2cl" && <DataTable rows={data.b2cl} rowKey={(r: any) => r.number + r.rate} columns={[{ key: "n", header: "Invoice", cell: (r: any) => r.number }, { key: "p", header: "POS", cell: (r: any) => r.pos }, ...taxCols]} empty={<p className="p-6 text-sm text-ink-500">No inter-state B2C invoices above ₹1,00,000.</p>} />}
            {tab === "b2cs" && <DataTable rows={data.b2cs} rowKey={(r: any) => r.pos + r.rate} columns={[{ key: "p", header: "Place of supply", cell: (r: any) => r.pos }, ...taxCols]} />}
            {tab === "cdn" && <DataTable rows={data.cdn} rowKey={(r: any) => r.number + r.rate} columns={[{ key: "t", header: "Type", cell: (r: any) => r.type }, { key: "n", header: "Note", cell: (r: any) => <div>{r.number}<div className="text-xs text-ink-500">against {r.invoice}</div></div> }, { key: "g", header: "GSTIN", cell: (r: any) => r.gstin || "—" }, ...taxCols]} />}
            {tab === "hsn" && <DataTable rows={data.hsn} rowKey={(r: any) => r.hsn + r.rate} columns={[{ key: "h", header: "HSN", cell: (r: any) => r.hsn }, { key: "q", header: "Qty", className: "text-right", cell: (r: any) => r.qty }, { key: "v", header: "Value", className: "text-right", cell: (r: any) => inr(r.value) }, ...taxCols]} />}
            {tab === "docs" && <div className="p-5 text-sm"><p>Invoices from <b>{data.docs.from || "—"}</b> to <b>{data.docs.to || "—"}</b></p><p>Total issued: <b>{data.docs.total}</b> · Cancelled: <b>{data.docs.cancelled}</b> · Net issued: <b>{data.docs.total - data.docs.cancelled}</b></p><p>Credit notes: <b>{data.docs.creditNotes}</b></p></div>}
          </Card>
          <p className="text-xs text-ink-500">Tip: file GSTR-1 separately for each GSTIN — select the store above. Figures follow the rate-wise layout of the GST portal offline tool.</p>
        </div>
      )}
    </div>
  );
}
