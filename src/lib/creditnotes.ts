import crypto from "crypto";
import bcrypt from "bcryptjs";
import { Types } from "mongoose";
import { CreditNote, User } from "@/models";
import { signToken } from "./session";
import { bad, forbidden, HttpError } from "./api";
import { can, type Role } from "./constants";

/** A short-lived, single-use token that lets one bill redeem the credit note. */
export async function issueRedeemToken(cnId: Types.ObjectId | string, extra: Record<string, unknown> = {}, meta: { via: string; by?: string } = { via: "otp" }) {
  const nonce = crypto.randomBytes(12).toString("hex");
  await CreditNote.updateOne({ _id: cnId }, { $set: { redeemNonce: nonce, ...extra }, $unset: { otpHash: 1, otpExpires: 1 } });
  return signToken({ cn: String(cnId), nonce, ...meta }, 30 * 60);
}

const tries = new Map<string, { n: number; at: number }>();
/** Manager / admin types their own login at the counter to approve without the customer's OTP. */
export async function verifyApprover(email: string, password: string) {
  const key = String(email || "").toLowerCase().trim();
  if (!key || !password) throw bad("Enter the manager's email and password");
  const t = tries.get(key);
  if (t && t.n >= 5 && Date.now() - t.at < 10 * 60000) throw new HttpError(429, "Too many attempts. Try again in a few minutes.");
  const u = await User.findOne({ email: key }).select("+passwordHash name role active");
  if (!u || !u.active || !(await bcrypt.compare(String(password), u.passwordHash))) {
    tries.set(key, { n: (t?.n || 0) + 1, at: Date.now() });
    throw bad("Manager login is incorrect");
  }
  tries.delete(key);
  if (!can(u.role as Role, "cn.approve")) throw forbidden(`${u.name} is not allowed to approve credit notes. A manager or admin must approve.`);
  return { id: String(u._id), name: u.name };
}
