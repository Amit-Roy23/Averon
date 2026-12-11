import { Types } from "mongoose";
import { applyStock } from "./stock";

export async function moveStock(id: Types.ObjectId, number: string, from: unknown, to: unknown, items: { product: unknown; variant: unknown; qty: number; name: string }[], userId: string) {
  await applyStock(items.flatMap((i) => [
    { location: from as string, product: i.product as string, variant: i.variant as string, change: -i.qty, kind: "transfer_out", name: i.name, refType: "Transfer", ref: id, refNo: number, user: userId },
    { location: to as string, product: i.product as string, variant: i.variant as string, change: i.qty, kind: "transfer_in", name: i.name, refType: "Transfer", ref: id, refNo: number, user: userId },
  ]), { allowNegative: false });
}
