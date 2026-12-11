import crypto from "crypto";
import { route, body, bad, forbidden, HttpError } from "@/lib/api";
import { CreditNote } from "@/models";
import { hashOtp } from "@/lib/otp";
import { signToken } from "@/lib/session";

/** Verify OTP (or manager override) → short-lived single-use token for redeeming at billing */
export const POST = route(async ({ req, user }) => {
  const { id, otp, override } = await body<{ id: string; otp?: string; override?: boolean }>(req);
  const cn = await CreditNote.findById(id).select("+otpHash +otpExpires +otpAttempts");
  if (!cn || cn.status !== "active") throw bad("Credit note is not active");
  if (override) {
    if (user.role !== "admin" && user.role !== "manager") throw forbidden("Only a manager can approve without OTP");
  } else {
    if (!cn.otpHash || !cn.otpExpires || cn.otpExpires < new Date()) throw bad("OTP expired. Please resend.");
    if ((cn.otpAttempts || 0) >= 5) throw new HttpError(429, "Too many wrong attempts. Please resend OTP.");
    if (hashOtp(String(cn._id), String(otp || "").trim()) !== cn.otpHash) {
      await CreditNote.updateOne({ _id: cn._id }, { $inc: { otpAttempts: 1 } });
      throw bad("Incorrect OTP");
    }
  }
  const nonce = crypto.randomBytes(12).toString("hex");
  await CreditNote.updateOne({ _id: cn._id }, { $set: { redeemNonce: nonce }, $unset: { otpHash: 1, otpExpires: 1 } });
  const token = await signToken({ cn: String(cn._id), nonce }, 30 * 60);
  return { token, balance: cn.balance, number: cn.number };
}, { perm: "pos" });
