"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Flashlight, FlashlightOff, Keyboard, SwitchCamera } from "lucide-react";
import { Button, Input, Modal } from "./ui";

/* Formats used on garment tags / retail barcodes */
const FORMATS = ["ean_13", "ean_8", "code_128", "code_39", "code_93", "upc_a", "upc_e", "itf", "codabar", "qr_code"];

type Detector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };
type DetectorCtor = { new (o: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> };

function cameraError(e: unknown): string {
  const name = (e as { name?: string })?.name || "";
  if (typeof window !== "undefined" && !window.isSecureContext) return "The camera only works on a secure (https://) address. Open the app from its https:// link (your Vercel URL), not an http:// or IP address.";
  if (name === "NotAllowedError" || name === "SecurityError") return "Camera permission was blocked. Tap the lock / ⓘ icon in the address bar → Permissions → Camera → Allow, then try again.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "No camera was found on this device.";
  if (name === "NotReadableError" || name === "AbortError") return "The camera is busy in another app (WhatsApp, camera app…). Close it and try again.";
  return (e as Error)?.message || "Camera not available";
}

/**
 * Camera barcode scanner for phones / tablets / laptops (USB scanners type straight into the input box).
 * Uses the phone's built-in BarcodeDetector when present (fast, Android Chrome / Safari 17+),
 * otherwise the ZXing decoder. Rear camera, HD, continuous focus, torch and camera switch.
 * `continuous` keeps the camera open for scanning many items (billing); otherwise it closes after one code.
 */
export function CameraScanner({ open, onClose, onCode, continuous = false }: { open: boolean; onClose: () => void; onCode: (code: string) => void; continuous?: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const cb = useRef(onCode);
  useEffect(() => { cb.current = onCode; }, [onCode]);
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);
  const [cams, setCams] = useState<MediaDeviceInfo[]>([]);
  const [camIdx, setCamIdx] = useState(-1); // -1 = default rear camera
  const [torch, setTorch] = useState<boolean | null>(null); // null = not supported
  const [last, setLast] = useState("");
  const [manual, setManual] = useState(false);
  const [code, setCode] = useState("");
  const trackRef = useRef<MediaStreamTrack | null>(null);

  const emit = useCallback((text: string) => {
    navigator.vibrate?.(60);
    setLast(text);
    cb.current(text);
  }, []);

  useEffect(() => {
    if (!open || manual) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let zxingStop: (() => void) | undefined;
    let lastText = "", lastAt = 0;
    const hit = (text: string) => {
      const now = Date.now();
      if (!text || (text === lastText && now - lastAt < 2000)) return;
      lastText = text; lastAt = now;
      emit(text.trim());
    };
    setError(""); setStarting(true); setTorch(null);
    (async () => {
      try {
        if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(""), { name: "SecurityError" });
        // wait for the modal to mount the <video>
        for (let i = 0; i < 40 && !videoRef.current; i++) await new Promise((r) => setTimeout(r, 25));
        const video = videoRef.current;
        if (!video || cancelled) return;
        const cam = cams[camIdx];
        const constraints: MediaStreamConstraints = {
          audio: false,
          video: cam ? { deviceId: { exact: cam.deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } }
            : { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        };
        try { stream = await navigator.mediaDevices.getUserMedia(constraints); }
        catch (e) { if ((e as Error).name === "OverconstrainedError") stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false }); else throw e; }
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
        const track = stream.getVideoTracks()[0];
        trackRef.current = track;
        // continuous autofocus + torch support where the phone exposes them
        const caps = (track.getCapabilities?.() || {}) as MediaTrackCapabilities & { focusMode?: string[]; torch?: boolean };
        if (caps.focusMode?.includes("continuous")) track.applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] }).catch(() => {});
        if (caps.torch) setTorch(false);
        video.setAttribute("playsinline", "true"); video.setAttribute("muted", "true");
        video.muted = true; video.playsInline = true;
        video.srcObject = stream;
        await video.play().catch(() => {});
        if (!cams.length) navigator.mediaDevices.enumerateDevices().then((d) => !cancelled && setCams(d.filter((x) => x.kind === "videoinput"))).catch(() => {});
        setStarting(false);

        const BD = (window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
        let detector: Detector | null = null;
        if (BD) {
          try {
            const supported = (await BD.getSupportedFormats?.()) || FORMATS;
            const formats = FORMATS.filter((f) => supported.includes(f));
            if (formats.length) detector = new BD({ formats });
          } catch { detector = null; }
        }
        if (detector) {
          const loop = async () => {
            if (cancelled) return;
            if (video.readyState >= 2) {
              try { const r = await detector!.detect(video); if (r[0]?.rawValue) hit(r[0].rawValue); } catch { /* frame not ready */ }
            }
            timer = setTimeout(loop, 120);
          };
          loop();
        } else {
          const [{ BrowserMultiFormatReader }, { DecodeHintType, BarcodeFormat }] = await Promise.all([import("@zxing/browser"), import("@zxing/library")]);
          const hints = new Map();
          hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.CODE_128, BarcodeFormat.CODE_39, BarcodeFormat.CODE_93,
            BarcodeFormat.UPC_A, BarcodeFormat.UPC_E, BarcodeFormat.ITF, BarcodeFormat.CODABAR, BarcodeFormat.QR_CODE]);
          hints.set(DecodeHintType.TRY_HARDER, true);
          const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 100 });
          const controls = await reader.decodeFromVideoElement(video, (res) => { if (res) hit(res.getText()); });
          if (cancelled) controls.stop(); else zxingStop = () => controls.stop();
        }
      } catch (e) {
        if (!cancelled) { setError(cameraError(e)); setStarting(false); }
      }
    })();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      zxingStop?.();
      stream?.getTracks().forEach((t) => t.stop());
      trackRef.current = null;
      if (videoRef.current) videoRef.current.srcObject = null;
    };
  }, [open, manual, camIdx]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (!open) { setLast(""); setManual(false); setCode(""); } }, [open]);

  async function toggleTorch() {
    const t = trackRef.current;
    if (!t || torch === null) return;
    try { await t.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] }); setTorch(!torch); } catch { setTorch(null); }
  }
  function nextCam() {
    if (cams.length < 2) return;
    setCamIdx((i) => (i + 1) % cams.length);
  }
  function submitManual() {
    const c = code.trim();
    if (!c) return;
    emit(c); setCode("");
  }

  return (
    <Modal open={open} onClose={onClose} title="Scan barcode" size="sm"
      footer={<Button variant="ghost" onClick={onClose}>{continuous && last ? "Done" : "Close"}</Button>}>
      {manual ? (
        <form onSubmit={(e) => { e.preventDefault(); submitManual(); }} className="space-y-3">
          <Input autoFocus inputMode="numeric" placeholder="Type the barcode number" value={code} onChange={(e) => setCode(e.target.value)} className="text-center text-lg tracking-widest" />
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="flex-1" onClick={() => setManual(false)}>Use camera</Button>
            <Button type="submit" className="flex-1" disabled={!code.trim()}>Add</Button>
          </div>
        </form>
      ) : error ? (
        <div className="space-y-3">
          <p className="rounded-xl bg-red-50 px-3 py-2.5 text-sm text-red-700">{error}</p>
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setManual(true)} icon={<Keyboard className="h-4 w-4" />}>Type barcode</Button>
            <Button className="flex-1" onClick={() => { setError(""); setCamIdx((i) => (i === -1 ? -2 : -1)); }}>Try again</Button>
          </div>
        </div>
      ) : (
        <div className="relative overflow-hidden rounded-2xl bg-black">
          <video ref={videoRef} className="aspect-[4/3] w-full object-cover" muted playsInline autoPlay />
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="relative h-[42%] w-[82%] rounded-xl border-2 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]">
              <div className="absolute inset-x-3 top-1/2 h-0.5 -translate-y-1/2 animate-pulse bg-red-500 shadow-[0_0_12px_red]" />
            </div>
          </div>
          {starting && <div className="absolute inset-0 grid place-items-center text-sm text-white/80">Starting camera…</div>}
          <div className="absolute bottom-2 right-2 flex gap-2">
            {torch !== null && <button onClick={toggleTorch} className="rounded-full bg-black/55 p-2.5 text-white" aria-label="Torch">{torch ? <FlashlightOff className="h-5 w-5" /> : <Flashlight className="h-5 w-5" />}</button>}
            {cams.length > 1 && <button onClick={nextCam} className="rounded-full bg-black/55 p-2.5 text-white" aria-label="Switch camera"><SwitchCamera className="h-5 w-5" /></button>}
            <button onClick={() => setManual(true)} className="rounded-full bg-black/55 p-2.5 text-white" aria-label="Type barcode"><Keyboard className="h-5 w-5" /></button>
          </div>
        </div>
      )}
      <p className="mt-3 text-center text-xs text-ink-500">
        {last ? <>Scanned <b className="font-mono text-ink-800">{last}</b>{continuous ? " · keep scanning the next item" : ""}</>
          : "Hold the barcode inside the box, 10–20 cm away, in good light."}
      </p>
    </Modal>
  );
}
