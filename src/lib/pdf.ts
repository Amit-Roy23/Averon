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

/** Print only the given element using the template's paper size */
export function printElement(el: HTMLElement, pageCss: string) {
  const style = document.createElement("style");
  style.id = "print-page-size";
  document.getElementById("print-page-size")?.remove();
  style.textContent = pageCss;
  document.head.appendChild(style);
  document.querySelectorAll(".print-area").forEach((e) => e.classList.remove("print-area"));
  el.classList.add("print-area");
  setTimeout(() => window.print(), 50);
}
