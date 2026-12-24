import { route, body, bad, forbidden, HttpError } from "@/lib/api";
import { CreditNote } from "@/models";
import { hashOtp } from "@/lib/otp";
import { can } from "@/lib/constants";
import { issueRedeemToken, verifyApprover } from "@/lib/creditnotes";

/**
 * Unlock a credit note for one bill. Accepted proofs:
 *  - otp:       the 6-digit code sent to the customer's registered mobile
 *  - override:  the signed-in user is a manager / admin
 *  - manager:   a manager / admin enters their own login on the counter screen
 * Returns a 30-minute single-use token.
 */
export const POST = route(async ({ req, user }) => {
  const { id, otp, override, manager } = await body<{ id: string; otp?: string; override?: boolean; manager?: { email: string; password: string } }>(req);
  const cn = await CreditNote.findById(id).select("+otpHash +otpExpires +otpAttempts");
  if (!cn || cn.status !== "active") throw bad("Credit note is not active");
  if (cn.validTill && cn.validTill < new Date()) throw bad("Credit note has expired");
  let via = "otp", approvedBy = "";
  if (override) {
    if (!can(user.role, "cn.approve")) throw forbidden("Only a manager or admin can approve without OTP");
    via = "manager"; approvedBy = user.name;
  } else if (manager) {
    const m = await verifyApprover(manager.email, manager.password);
    via = "manager"; approvedBy = m.name;
  } else {
    if (!String(otp || "").trim()) throw bad("Enter the OTP, or get a manager's approval");
    if (!cn.otpHash || !cn.otpExpires || cn.otpExpires < new Date()) throw bad("OTP expired. Please resend.");
    if ((cn.otpAttempts || 0) >= 5) throw new HttpError(429, "Too many wrong attempts. Please resend OTP.");
    if (hashOtp(String(cn._id), String(otp).trim()) !== cn.otpHash) {
      await CreditNote.updateOne({ _id: cn._id }, { $inc: { otpAttempts: 1 } });
      throw bad("Incorrect OTP");
    }
  }
  const token = await issueRedeemToken(cn._id, via === "manager" ? { "approval.status": "approved", "approval.decidedByName": approvedBy, "approval.decidedAt": new Date() } : {}, { via, by: approvedBy });
  return { token, balance: cn.balance, number: cn.number, via, approvedBy };
}, { perm: "pos" });
