import { route, bad, notFound, assertLocation } from "@/lib/api";
import { CreditNote } from "@/models";
import { sendWhatsAppDocument } from "@/lib/whatsapp";
import { inr } from "@/lib/format";

export const POST = route<{ id: string }>(async ({ req, params, user }) => {
  const cn = await CreditNote.findById(params.id).populate("location", "name").lean();
  if (!cn) throw notFound();
  assertLocation(user, String((cn.location as { _id: unknown })._id));
  const fd = await req.formData();
  const pdf = fd.get("file");
  const phone = String(fd.get("phone") || cn.customerSnapshot?.phone || "");
  if (!(pdf instanceof Blob)) throw bad("PDF missing");
  await sendWhatsAppDocument({
    to: phone, pdf, filename: `CreditNote-${cn.number.replace(/\//g, "-")}.pdf`,
    caption: `Dear ${cn.customerSnapshot?.name || "Customer"}, credit note ${cn.number} for ${inr(cn.amount)} has been issued. Show this at your next purchase.`,
    bodyParams: [cn.customerSnapshot?.name || "Customer", cn.number, inr(cn.amount)],
  });
  return { ok: true };
}, { perm: ["returns", "sales.view"] });
