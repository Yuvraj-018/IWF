import type { Request } from "express";
import type { Types } from "mongoose";
import { Donation, type IDonation } from "../models/Donation.js";
import { Refund, type IRefund, type RefundStatus } from "../models/Refund.js";
import { Verification } from "../models/Verification.js";
import { getNextRefundNo } from "../utils/idGenerator.js";
import { logAudit } from "./auditService.js";
import { postLedgerOnce } from "./paymentLedger.js";

export const REFUND_LOCK_MS = 2 * 60 * 1000;
/** Money that went back, or is on its way. */
const DONE: RefundStatus[] = ["processed", "approved"];

const donationPaise = (d: Pick<IDonation, "amount" | "amountPaise">) => d.amountPaise || Math.round((d.amount || 0) * 100);

async function refundedPaise(donationId: any): Promise<number> {
  const done = await Refund.find({ donationId, status: { $in: DONE } }).select("amountPaise");
  return done.reduce((sum, r) => sum + r.amountPaise, 0);
}

async function postRefundLedger(donation: IDonation, refund: IRefund, direction: "debit" | "credit", by: string): Promise<void> {
  try {
    await postLedgerOnce({
      idempotencyKey: `${direction === "debit" ? "rfnd_debit" : "rfnd_undo"}_${refund.refundNo}`,
      direction,
      amountPaise: refund.amountPaise,
      type: "refund",
      head: `${direction === "debit" ? "Refund" : "Refund did not go through"} - ${donation.financialType || "Donation"}`,
      sourceType: "refund",
      sourceId: refund._id,
      workAreaId: donation.workAreaId || "GEN",
      initiativeId: donation.initiativeId,
      fundType: "general",
      paymentMethod: donation.paymentMode,
      createdBy: by,
    });
  } catch (e) {
    console.warn("Refund ledger entry creation warning:", e);
  }
}

const documentsOf = (d: IDonation) => ({ documentNo: { $in: [d.receiptNo, d.certificateNo].filter(Boolean) as string[] } });

/** The refund really happened: record it, update the donation, post the ledger and revoke the receipt if nothing is left. */
export async function completeRefund(
  donation: IDonation,
  refund: IRefund,
  razorpayRefundId: string | undefined,
  by: string,
  req?: Request
): Promise<void> {
  refund.status = "processed";
  refund.approvedBy = by;
  refund.failureReason = undefined;
  if (razorpayRefundId) refund.razorpayRefundId = razorpayRefundId;
  await refund.save();

  const isFullRefund = (await refundedPaise(donation._id)) >= donationPaise(donation);
  donation.paymentStatus = isFullRefund ? "Refunded" : "Partially Refunded";
  await donation.save();

  await logAudit({
    req,
    action: "finance.refund:process",
    resourceType: "refund",
    resourceId: refund._id.toString(),
    after: { refundNo: refund.refundNo, donationId: donation._id.toString(), amountPaise: refund.amountPaise, reason: refund.reason },
    reason: `Refund ${refund.refundNo} processed by ${by}`,
  });
  await postRefundLedger(donation, refund, "debit", by);

  // Nothing left of the donation: its receipt and certificate no longer verify.
  if (isFullRefund) {
    await Verification.updateMany(documentsOf(donation), {
      status: "Revoked",
      "details.revokedAt": new Date(),
      "details.revocationReason": `Full refund processed under ${refund.refundNo}: ${refund.reason}`,
    });
  }
}

/** The bank turned the refund down after it was accepted: the money is still ISLAH's, so everything is put back. */
export async function undoRefund(donation: IDonation, refund: IRefund, reason: string): Promise<void> {
  const wasDone = DONE.includes(refund.status);
  refund.status = "failed";
  refund.failureReason = reason;
  await refund.save();
  if (!wasDone) return;

  const wasFull = donation.paymentStatus === "Refunded";
  donation.paymentStatus = (await refundedPaise(donation._id)) > 0 ? "Partially Refunded" : "Success";
  await donation.save();
  await postRefundLedger(donation, refund, "credit", "razorpay_webhook");
  if (wasFull) {
    await Verification.updateMany(documentsOf(donation), {
      $set: { status: "Verified" },
      $unset: { "details.revokedAt": 1, "details.revocationReason": 1 },
    });
  }
  await logAudit({
    action: "finance.refund:failed",
    resourceType: "refund",
    resourceId: refund._id.toString(),
    severity: "warning",
    after: { refundNo: refund.refundNo, amountPaise: refund.amountPaise },
    reason,
  });
}

/** Money taken back outside the CMS: a refund made in Razorpay's dashboard, or a lost dispute. */
export async function recordOutsideRefund(
  donation: IDonation,
  given: { gatewayId: string; amountPaise: number; reason: string; by: string }
): Promise<IRefund | null> {
  const left = donationPaise(donation) - (await refundedPaise(donation._id));
  const amountPaise = Math.min(given.amountPaise, left);
  if (amountPaise <= 0) return null;
  const refund = await Refund.create({
    refundNo: await getNextRefundNo(new Date().getFullYear()),
    donationId: donation._id,
    razorpayRefundId: given.gatewayId,
    amountPaise,
    reason: given.reason,
    status: "requested",
    requestedBy: given.by,
  });
  await completeRefund(donation, refund, given.gatewayId, given.by);
  return refund;
}

/** One change at a time per donation. Returns false when somebody else (the CMS or the webhook) is at it. */
export async function withRefundLock(donationId: Types.ObjectId, work: (donation: IDonation) => Promise<void>): Promise<boolean> {
  const donation = await Donation.findOneAndUpdate(
    {
      _id: donationId,
      $or: [{ refundLockedAt: { $exists: false } }, { refundLockedAt: { $lt: new Date(Date.now() - REFUND_LOCK_MS) } }],
    },
    { $set: { refundLockedAt: new Date() } },
    { new: true }
  );
  if (!donation) return false;
  try {
    await work(donation);
  } finally {
    await Donation.updateOne({ _id: donationId }, { $unset: { refundLockedAt: 1 } });
  }
  return true;
}
