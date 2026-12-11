import crypto from "crypto";
import { route, body, bad, assertLocation } from "@/lib/api";
import { CreditNote } from "@/models";
import { sendWhatsAppOtp, whatsappConfigured } from "@/lib/whatsapp";

import { hashOtp } from "@/lib/otp";

/** Look up a credit note and send an OTP to the customer's registered mobile. */
export const POST = route(async ({ req, user }) => {
  const { number, location } = await body<{ number: string; location: string }>(req);
  assertLocation(user, location);
  const cn = await CreditNote.findOne({ number: String(number || "").trim().toUpperCase() });
  if (!cn) throw bad("Credit note not found");
  if (cn.validTill && cn.validTill < new Date() && cn.status === "active") { cn.status = "expired"; await cn.save(); }
  if (cn.status !== "active" || cn.balance <= 0) throw bad(`Credit note is ${cn.status === "active" ? "fully used" : cn.status}`);
  const phone = cn.customerSnapshot?.phone || "";
  const masked = phone ? `******${phone.slice(-4)}` : "";
  const canOverride = user.role === "admin" || user.role === "manager";
  const info = { _id: cn._id, number: cn.number, balance: cn.balance, customer: cn.customerSnapshot?.name, phone: masked, validTill: cn.validTill, canOverride };
  const otp = String(crypto.randomInt(100000, 1000000));
  await CreditNote.updateOne({ _id: cn._id }, { $set: { otpHash: hashOtp(String(cn._id), otp), otpExpires: new Date(Date.now() + 10 * 60000), otpAttempts: 0 } });
  if (await whatsappConfigured()) {
    await sendWhatsAppOtp(phone, otp, `redeem credit note ${cn.number} (balance ₹${cn.balance})`);
    return { creditNote: info, sent: true };
  }
  // WhatsApp not configured: OTP cannot be delivered.
  return { creditNote: info, sent: false, devOtp: process.env.NODE_ENV !== "production" ? otp : undefined,
    message: canOverride ? "WhatsApp is not configured – OTP could not be sent. As a manager you can approve manually." : "WhatsApp is not configured – OTP could not be sent. Ask a manager to approve." };
}, { perm: "pos" });
