"use client";
import { useEffect, useRef, useState } from "react";
import { Modal } from "./ui";

/** Camera barcode scanner for phones / tablets (USB scanners work directly in the input box). */
export function CameraScanner({ open, onClose, onCode }: { open: boolean; onClose: () => void; onCode: (code: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open) return;
    let stop: (() => void) | undefined;
    let last = "";
    (async () => {
      try {
        const { BrowserMultiFormatReader } = await import("@zxing/browser");
        const reader = new BrowserMultiFormatReader();
        const controls = await reader.decodeFromConstraints({ video: { facingMode: "environment" } }, videoRef.current!, (res) => {
          const text = res?.getText();
          if (text && text !== last) { last = text; navigator.vibrate?.(60); onCode(text); setTimeout(() => (last = ""), 1500); }
        });
        stop = () => controls.stop();
      } catch (e) { setError((e as Error).message || "Camera not available"); }
    })();
    return () => stop?.();
  }, [open, onCode]);
  return (
    <Modal open={open} onClose={onClose} title="Scan barcode" size="sm">
      {error ? <p className="text-sm text-red-700">{error}. Allow camera permission and use HTTPS.</p> : (
        <div className="relative overflow-hidden rounded-2xl bg-black">
          <video ref={videoRef} className="aspect-[4/3] w-full object-cover" muted playsInline />
          <div className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-red-500/80 shadow-[0_0_12px_red]" />
        </div>
      )}
      <p className="mt-3 text-center text-xs text-ink-500">Point the camera at the barcode. Items are added automatically.</p>
    </Modal>
  );
}
