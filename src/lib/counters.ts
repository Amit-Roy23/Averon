import { Counter } from "@/models";
import { fyLabel } from "./format";

export async function nextSeq(key: string) {
  const c = await Counter.findOneAndUpdate({ _id: key }, { $inc: { seq: 1 } }, { upsert: true, new: true }).lean();
  return c!.seq as number;
}

/** e.g. INV/AVR1/25-26/00012 */
export async function nextDocNumber(kind: "INV" | "CN" | "PUR" | "TRF", locationCode?: string) {
  const fy = fyLabel();
  const key = `${kind}:${locationCode || "ALL"}:${fy}`;
  const seq = await nextSeq(key);
  const pad = String(seq).padStart(kind === "INV" ? 5 : 4, "0");
  return locationCode ? `${kind === "INV" ? "" : kind + "/"}${locationCode}/${fy}/${pad}` : `${kind}/${fy}/${pad}`;
}

/** Barcode for unbranded products: PREFIX + 8 digits, unique */
export async function nextBarcode(prefix = "AV") {
  const seq = await nextSeq("BARCODE");
  return `${prefix}${String(100000 + seq).padStart(8, "0")}`;
}
