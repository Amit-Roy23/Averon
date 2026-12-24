export type Paper = "a4" | "a5" | "80mm" | "58mm";
export const INVOICE_TEMPLATES: { id: number; name: string; paper: Paper; printer: "laser" | "thermal"; description: string }[] = [
  { id: 1, name: "Royal Maroon", paper: "a4", printer: "laser", description: "Maroon & gold header band, full GST breakup" },
  { id: 2, name: "Classic Tax Invoice", paper: "a4", printer: "laser", description: "Traditional bordered GST invoice layout" },
  { id: 3, name: "Minimal Ivory", paper: "a4", printer: "laser", description: "Clean, airy and modern" },
  { id: 4, name: "Heritage Gold Frame", paper: "a4", printer: "laser", description: "Elegant double gold frame, centred crest" },
  { id: 5, name: "Modern Side Panel", paper: "a4", printer: "laser", description: "Store details in a maroon side panel" },
  { id: 6, name: "Compact A5", paper: "a5", printer: "laser", description: "Half-page invoice, saves paper" },
  { id: 7, name: "Thermal 80 mm", paper: "80mm", printer: "thermal", description: "Receipt for 3-inch thermal printers" },
  { id: 8, name: "Thermal 58 mm", paper: "58mm", printer: "thermal", description: "Receipt for 2-inch thermal printers" },
];
/** The laser and thermal templates a store bills with (both printers can be used at the counter) */
export function storePrinters(loc: { invoiceTemplate?: number; laserTemplate?: number; thermalTemplate?: number } | null | undefined) {
  const def = loc?.invoiceTemplate || 1;
  const laser = loc?.laserTemplate || (def <= 6 ? def : 1);
  const thermal = loc?.thermalTemplate || (def >= 7 ? def : 7);
  return { laser, thermal, preferred: def >= 7 ? "thermal" as const : "laser" as const };
}
export const templateById = (id?: number) => INVOICE_TEMPLATES.find((t) => t.id === id) || INVOICE_TEMPLATES[0];
export const PAPER_CSS: Record<Paper, string> = {
  a4: "@page { size: A4; margin: 0 }",
  a5: "@page { size: A5; margin: 0 }",
  "80mm": "@page { size: 80mm auto; margin: 0 }",
  "58mm": "@page { size: 58mm auto; margin: 0 }",
};
export const PAPER_MM: Record<Paper, number> = { a4: 210, a5: 148, "80mm": 80, "58mm": 58 };
