"use client";
import type { Paper } from "@/components/invoice/templates";
import { PAPER_MM } from "@/components/invoice/templates";

/** Render a DOM element (the invoice) to a PDF Blob – identical to the printed copy. */
export async function elementToPdf(el: HTMLElement, paper: Paper): Promise<Blob> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas-pro"), import("jspdf")]);
  const holder = document.createElement("div");
  holder.style.cssText = "position:fixed;left:-20000px;top:0;background:#fff;z-index:-1";
  const clone = el.cloneNode(true) as HTMLElement;
  clone.style.transform = "none";
  clone.classList.remove("print-area");
  holder.appendChild(clone);
  document.body.appendChild(holder);
  try {
    await document.fonts?.ready;
    const canvas = await html2canvas(clone, { scale: 2, backgroundColor: "#ffffff", useCORS: true, logging: false });
    const wMm = PAPER_MM[paper];
    const pageH = paper === "a4" ? 297 : paper === "a5" ? 210 : (canvas.height * wMm) / canvas.width;
    const pdf = new jsPDF({ unit: "mm", format: [wMm, pageH], orientation: "portrait", compress: true });
    const imgH = (canvas.height * wMm) / canvas.width;
    const img = canvas.toDataURL("image/jpeg", 0.88);
    let y = 0;
    pdf.addImage(img, "JPEG", 0, 0, wMm, imgH);
    y += pageH;
    while (y < imgH - 1) {
      pdf.addPage([wMm, pageH], "portrait");
      pdf.addImage(img, "JPEG", 0, -y, wMm, imgH);
      y += pageH;
    }
    return pdf.output("blob");
  } finally {
    holder.remove();
  }
}

/**
 * Print only the given element.
 * The element is cloned into a body-level container and everything else is removed from the
 * print layout (display:none), so the page is exactly as tall as the document – essential for
 * roll-paper thermal printers. `@page { size: 80mm auto }` is not valid CSS, so for roll paper
 * the real height is measured and written in mm.
 */
export function printElement(el: HTMLElement, pageCss: string, opts: { thermal?: boolean } = {}) {
  document.getElementById("print-page-size")?.remove();
  document.querySelectorAll(".print-root").forEach((e) => e.remove());
  const root = document.createElement("div");
  root.className = "print-root" + (opts.thermal || / auto\s*;/.test(pageCss) ? " print-thermal" : "");
  const clone = el.cloneNode(true) as HTMLElement;
  clone.style.transform = "none";
  clone.classList.remove("print-area");
  root.appendChild(clone);
  document.body.appendChild(root);
  let css = pageCss;
  const m = pageCss.match(/size:\s*([\d.]+mm)\s+auto/);
  if (m) {
    // measure at print width (thermal styles apply via .print-thermal) and add a little feed
    const hMm = Math.ceil((clone.getBoundingClientRect().height * 25.4) / 96) + 8;
    css = pageCss.replace(/size:\s*[\d.]+mm\s+auto/, `size: ${m[1]} ${Math.max(hMm, 40)}mm`);
  }
  const style = document.createElement("style");
  style.id = "print-page-size";
  style.textContent = css;
  document.head.appendChild(style);
  document.documentElement.classList.add("printing");
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    document.documentElement.classList.remove("printing");
    root.remove();
  };
  window.addEventListener("afterprint", cleanup, { once: true });
  setTimeout(() => {
    window.print();
    // Safari / some Android builds never fire afterprint
    setTimeout(cleanup, 60000);
  }, 80);
}
