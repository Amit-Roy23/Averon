import { Types } from "mongoose";
import { route, body, bad, assertLocation, locationFilter } from "@/lib/api";
import { CreditNote } from "@/models";
import { can } from "@/lib/constants";
import { issueRedeemToken } from "@/lib/creditnotes";

/**
 * GET ?id=   — counter polls its own request; once approved it receives the single-use token (once).
 * GET        — managers: credit notes waiting for approval.
 */
export const GET = route(async ({ req, user }) => {
  const id = req.nextUrl.searchParams.get("id");
  if (id) {
    if (!Types.ObjectId.isValid(id)) throw bad("Invalid credit note");
    const cn = await CreditNote.findById(id).lean();
    if (!cn || !cn.approval?.status) throw bad("No approval request for this credit note");
    if (String(cn.approval.requestedBy) !== user.id && !can(user.role, "cn.approve")) throw bad("This request was made by someone else");
    if (cn.approval.status === "approved" && cn.status === "active") {
      // hand the token over exactly once: flip approved → used atomically
      const claimed = await CreditNote.findOneAndUpdate({ _id: cn._id, "approval.status": "approved" }, { $set: { "approval.status": "used" } });
      if (claimed) {
        const token = await issueRedeemToken(cn._id, {}, { via: "manager", by: cn.approval.decidedByName || "" });
        return { status: "approved", token, number: cn.number, balance: cn.balance, approvedBy: cn.approval.decidedByName };
      }
    }
    return { status: cn.approval.status, approvedBy: cn.approval.decidedByName };
  }
  if (!can(user.role, "cn.approve")) return { requests: [] };
  const f: Record<string, unknown> = { "approval.status": "pending", status: "active" };
  const locs = await locationFilter(user, null);
  if (locs) f["approval.location"] = { $in: locs.map((l) => new Types.ObjectId(l)) };
  const requests = await CreditNote.find(f).select("number balance customerSnapshot approval validTill").populate("approval.location", "name").sort({ "approval.requestedAt": -1 }).limit(50).lean();
  return { requests };
}, { perm: "pos" });

/** Counter asks a manager to approve redeeming this credit note (customer cannot give the OTP). */
export const POST = route(async ({ req, user }) => {
  const { id, location, reason } = await body<{ id: string; location: string; reason?: string }>(req);
  assertLocation(user, location);
  const cn = await CreditNote.findById(id);
  if (!cn || cn.status !== "active" || cn.balance <= 0) throw bad("Credit note is not active");
  cn.approval = { status: "pending", location, requestedBy: user.id, requestedByName: user.name, requestedAt: new Date(), reason: String(reason || "").slice(0, 200) } as never;
  await cn.save();
  return { status: "pending" };
}, { perm: "pos" });
