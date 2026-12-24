"use client";
import { useEffect, useState } from "react";
import { Camera, Wand2 } from "lucide-react";
import { Input, useDebounced } from "./ui";
import { CameraScanner } from "./BarcodeScanner";
import { api } from "@/lib/client";

/**
 * Barcode / item code input: type it, scan it with a USB/Bluetooth scanner (types + Enter) or the phone camera,
 * or generate a unique store code. Warns at once when the code already belongs to another product.
 */
export function BarcodeField({ value, onChange, disabled, placeholder, productId, siblings = [] }: {
  value: string; onChange: (v: string) => void; disabled?: boolean; placeholder?: string; productId?: string; siblings?: string[];
}) {
  const [camera, setCamera] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dup, setDup] = useState<string | null>(null);
  const dv = useDebounced(value, 400);
  useEffect(() => {
    if (!dv || disabled) { setDup(null); return; }
    let live = true;
    api(`/api/barcodes/check?code=${encodeURIComponent(dv)}${productId ? `&exclude=${productId}` : ""}`)
      .then((r) => live && setDup(r.exists ? `Already used by “${r.product.name}”` : null)).catch(() => live && setDup(null));
    return () => { live = false; };
  }, [dv, productId, disabled]);
  const repeated = !!value && siblings.filter((s) => s === value).length > 0;
  async function generate() {
    setBusy(true);
    try { const r = await api("/api/barcodes/next", { method: "POST" }); onChange(r.barcode); } finally { setBusy(false); }
  }
  const err = repeated ? "Repeated in this product" : dup;
  return (
    <div>
      <div className="flex gap-1">
        <Input value={value} disabled={disabled} className={err ? "border-red-400 font-mono" : "font-mono"} placeholder={placeholder}
          onChange={(e) => onChange(e.target.value.trim())} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} aria-invalid={!!err} />
        {!disabled && <>
          <button type="button" onClick={() => setCamera(true)} className="grid h-11 w-10 shrink-0 place-items-center rounded-xl border border-cream-300 text-ink-600 hover:bg-cream-100" title="Scan with camera" aria-label="Scan barcode with camera"><Camera className="h-4 w-4" /></button>
          <button type="button" onClick={generate} disabled={busy} className="grid h-11 w-10 shrink-0 place-items-center rounded-xl border border-cream-300 text-ink-600 hover:bg-cream-100 disabled:opacity-50" title="Generate a unique code" aria-label="Generate barcode"><Wand2 className="h-4 w-4" /></button>
        </>}
      </div>
      {err && <p className="mt-1 text-xs text-red-600">{err}</p>}
      <CameraScanner open={camera} onClose={() => setCamera(false)} onCode={(c) => { setCamera(false); onChange(c.trim()); }} />
    </div>
  );
}
