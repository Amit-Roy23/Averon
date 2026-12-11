import { route, bad, notFound, assertLocation } from "@/lib/api";
import { Sale } from "@/models";
import { sendWhatsAppDocument } from "@/lib/whatsapp";
import { inr } from "@/lib/format";

/** Receives the invoice PDF rendered in the browser (identical to the printed copy) and sends it via WhatsApp. */
export const POST = route<{ id: string }>(async ({ req, params, user }) => {
  const sale = await Sale.findById(params.id).populate("location", "name").lean();
  if (!sale) throw notFound();
  assertLocation(user, String((sale.location as { _id: unknown })._id));
  const fd = await req.formData();
  const pdf = fd.get("file");
  const phone = String(fd.get("phone") || sale.customerSnapshot?.phone || "");
  if (!(pdf instanceof Blob)) throw bad("Invoice PDF missing");
  if (phone.replace(/\D/g, "").length < 10) throw bad("Customer mobile number is required to send on WhatsApp");
  const store = (sale.location as { name?: string })?.name || "Averon";
  const filename = `Invoice-${sale.number.replace(/\//g, "-")}.pdf`;
  await sendWhatsAppDocument({
    to: phone, pdf, filename,
    caption: `Dear ${sale.customerSnapshot?.name || "Customer"}, thank you for shopping at ${store}. Your invoice ${sale.number} for ${inr(sale.totals?.grandTotal)} is attached.`,
    bodyParams: [sale.customerSnapshot?.name || "Customer", sale.number, inr(sale.totals?.grandTotal)],
  });
  await Sale.updateOne({ _id: sale._id }, { $set: { whatsappSentAt: new Date() } });
  return { ok: true };
}, { perm: "sales.view" });
