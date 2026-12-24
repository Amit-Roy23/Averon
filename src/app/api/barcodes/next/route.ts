import { route } from "@/lib/api";
import { nextBarcode } from "@/lib/counters";
import { getSettings } from "@/lib/settings";

/** Reserve the next unique store barcode (used by the "Generate" button) */
export const POST = route(async () => {
  const s = await getSettings();
  return { barcode: await nextBarcode(s.barcodePrefix || "AV") };
}, { perm: ["products.manage", "purchases.manage"] });
