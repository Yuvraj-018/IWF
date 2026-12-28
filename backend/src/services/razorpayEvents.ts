import { razorpayInstance } from "../config/razorpay.js";
import { Contact } from "../models/Contact.js";
import { Donation } from "../models/Donation.js";
import { LedgerEntry } from "../models/LedgerEntry.js";
import { PaymentAttempt } from "../models/PaymentAttempt.js";
import { PaymentDispute } from "../models/PaymentDispute.js";
import { Refund } from "../models/Refund.js";
import { markAttemptPaid, recordDonationPayment, savePaymentFee } from "./donationPayment.js";
import { applyPaidOrder, isMembershipOrder, tellStaffAboutPayment } from "./membershipPayment.js";
import { postLedgerOnce } from "./paymentLedger.js";
import { completeRefund, recordOutsideRefund, undoRefund, withRefundLock } from "./refundService.js";
import { saveSettlement } from "./settlementService.js";

/**
 * What each Razorpay webhook event does. Every step may run twice and in any order: Razorpay repeats
 * events, and a late "failed" can arrive after "paid". An error makes Razorpay send the event again later.
 */

/** The events to tick in Razorpay's dashboard; staff see this list in the CMS. */
export const WEBHOOK_EVENTS = [
  "payment.authorized",
  "payment.captured",
  "payment.failed",
  "order.paid",
  "refund.created",
  "refund.processed",
  "refund.failed",
  "payment.dispute.created",
  "payment.dispute.under_review",
  "payment.dispute.action_required",
  "payment.dispute.won",
  "payment.dispute.lost",
  "payment.dispute.closed",
  "settlement.processed",
];

/** Money that arrived: a membership fee or a donation, whichever the order was made for. */
export async function recordCapturedPayment(payment: any): Promise<void> {
  // The order ISLAH created says what the money is for; the payment's own notes come from the browser.
  const order: any = payment.order_id ? await razorpayInstance.orders.fetch(payment.order_id) : null;
  const notes = { ...(payment.notes || {}), ...(order?.notes || {}) };
  const forMembership = order
    ? isMembershipOrder(order.notes)
    : isMembershipOrder(notes) || notes.purpose === "membership" || Boolean(notes.memberNo) || Boolean(notes.category && notes.years);

  if (forMembership && order) {
    // Usually the browser has done this already; if it was closed after paying, it happens here.
    const outcome = await applyPaidOrder(order, payment);
    if (!outcome.ok && outcome.code === "STILL_PROCESSING") throw new Error(outcome.message);
    await markAttemptPaid(payment.order_id, payment.id);
    return;
  }
  if (forMembership) {
    await tellStaffAboutPayment(payment.id, "It was not paid through the website's membership form.", {
      ...notes,
      email: notes.email || payment.email,
      phone: notes.phone || payment.contact,
    });
    return;
  }
  await recordDonationPayment({
    paymentId: payment.id,
    orderId: payment.order_id,
    paidRupees: Number(payment.amount) / 100,
    notes,
    payment,
  });
  await savePaymentFee(payment);
}

const donationOf = (paymentId: string) =>
  Donation.findOne({ $or: [{ razorpayPaymentId: paymentId }, { transactionId: paymentId }] }).select("_id");

/** One line in the CMS inbox about money that no record can take. */
async function tellStaff(reference: string, subject: string, message: string): Promise<void> {
  await Contact.updateOne(
    { referenceNumber: reference, enquiryType: "Payment" },
    {
      $setOnInsert: {
        name: "Razorpay",
        email: "Not given",
        phone: "Not given",
        subject,
        message,
        source: "Other",
        status: "Unread",
      },
    },
    { upsert: true, setDefaultsOnInsert: true }
  );
}

/** A membership fee given back: the books follow Razorpay, the membership itself is for staff to decide. */
async function postFeeRefund(event: string, r: any): Promise<boolean> {
  const fee = await LedgerEntry.findOne({ idempotencyKey: `rzp_pay_${r.payment_id}`, sourceType: "member" }).lean();
  if (!fee) return false;
  const back = event === "refund.failed";
  if (back && !(await LedgerEntry.exists({ idempotencyKey: `rfnd_debit_${r.id}` }))) return true;
  if (!back && (await LedgerEntry.exists({ idempotencyKey: `rfnd_undo_${r.id}` }))) return true;
  await postLedgerOnce({
    idempotencyKey: `${back ? "rfnd_undo" : "rfnd_debit"}_${r.id}`,
    direction: back ? "credit" : "debit",
    amountPaise: Number(r.amount),
    type: "refund",
    head: back ? "Refund did not go through - Membership fee" : "Refund - Membership fee",
    sourceType: "member",
    sourceId: fee.sourceId,
    workAreaId: fee.workAreaId,
    fundType: "general",
    paymentMethod: fee.paymentMethod,
    createdBy: "razorpay_webhook",
  });
  return true;
}

async function onRefund(event: string, r: any): Promise<void> {
  const rupees = `₹${(Number(r.amount) / 100).toLocaleString("en-IN")}`;
  const donation = await donationOf(r.payment_id);
  if (!donation) {
    const isFee = await postFeeRefund(event, r);
    if (event !== "refund.failed") {
      await tellStaff(
        r.id,
        "A refund needs attention",
        isFee
          ? `${rupees} of the membership fee ${r.payment_id} was refunded in Razorpay (${r.id}). The finance books are updated. Please decide whether that membership stays active.`
          : `${rupees} of payment ${r.payment_id} was refunded in Razorpay (${r.id}), but no donation or membership in the CMS has this payment.`
      );
    }
    return;
  }
  const free = await withRefundLock(donation._id as any, async (d) => {
    const mine = await Refund.findOne({
      donationId: d._id,
      $or: [{ razorpayRefundId: r.id }, ...(r.notes?.refundNo ? [{ refundNo: String(r.notes.refundNo) }] : [])],
    });
    if (event === "refund.failed") {
      if (mine && mine.status !== "failed") await undoRefund(d, mine, "The bank did not accept the refund. The money is still with ISLAH.");
      return;
    }
    // Razorpay's last word on it was "failed"; an older "created" arriving late does not change that.
    if (mine?.razorpayRefundId && mine.status === "failed" && event === "refund.created") return;
    if (mine) {
      if (mine.status !== "processed") await completeRefund(d, mine, r.id, mine.requestedBy);
      return;
    }
    await recordOutsideRefund(d, {
      gatewayId: r.id,
      amountPaise: Number(r.amount),
      reason: String(r.notes?.reason || "Refunded in Razorpay's dashboard").slice(0, 250),
      by: "Razorpay dashboard",
    });
  });
  if (!free) throw new Error(`A refund for ${r.payment_id} is being processed; waiting for Razorpay's next try`);
}

async function onDispute(d: any, at: Date): Promise<void> {
  const donation = await donationOf(d.payment_id);
  const facts = {
    paymentId: String(d.payment_id),
    donationId: donation?._id,
    amountPaise: Number(d.amount),
    reason: d.reason_description || d.reason_code,
    phase: d.phase,
    status: String(d.status),
    ...(d.respond_by ? { respondBy: new Date(Number(d.respond_by) * 1000) } : {}),
    lastEventAt: at,
  };
  try {
    // Only a newer event may change it.
    await PaymentDispute.updateOne({ disputeId: d.id, lastEventAt: { $not: { $gt: at } } }, { $set: facts }, { upsert: true });
  } catch (e: any) {
    if (e?.code !== 11000) throw e;
    return;
  }
  if (d.status !== "lost" || !donation) return;
  // Lost: Razorpay took the money back from ISLAH, the same as a refund.
  const free = await withRefundLock(donation._id as any, async (doc) => {
    if (await Refund.exists({ razorpayRefundId: d.id })) return;
    await recordOutsideRefund(doc, {
      gatewayId: d.id,
      amountPaise: Number(d.amount_deducted || d.amount),
      reason: `Dispute lost: ${facts.reason || "the donor's bank took the money back"}`.slice(0, 250),
      by: "Razorpay dispute",
    });
  });
  if (!free) throw new Error(`A refund for ${d.payment_id} is being processed; waiting for Razorpay's next try`);
}

/** Returns false for an event ISLAH has no use for. */
export async function applyRazorpayEvent(event: string, payload: any, createdAt?: number): Promise<boolean> {
  const payment = payload?.payment?.entity;
  switch (event) {
    case "payment.captured":
    case "order.paid":
      if (!payment?.id) return false;
      await recordCapturedPayment(payment);
      return true;
    case "payment.authorized":
      if (!payment?.order_id) return false;
      await PaymentAttempt.updateOne(
        { orderId: payment.order_id, status: { $in: ["started", "failed"] } },
        { $set: { status: "authorized", paymentId: payment.id }, $unset: { failureReason: 1 } }
      );
      return true;
    case "payment.failed":
      if (!payment?.order_id) return false;
      // The donor may try again on the same order, and that success counts, so "paid" is never changed.
      await PaymentAttempt.updateOne(
        { orderId: payment.order_id, status: { $ne: "paid" } },
        {
          $set: {
            status: "failed",
            paymentId: payment.id,
            failureReason: String(payment.error_description || payment.error_reason || "Razorpay gave no reason").slice(0, 300),
          },
          $inc: { failures: 1 },
        }
      );
      return true;
    case "refund.created":
    case "refund.processed":
    case "refund.failed":
      if (!payload?.refund?.entity?.payment_id) return false;
      await onRefund(event, payload.refund.entity);
      return true;
    case "settlement.processed":
      if (!payload?.settlement?.entity?.id) return false;
      await saveSettlement(payload.settlement.entity);
      return true;
    default:
      if (event.startsWith("payment.dispute.") && payload?.dispute?.entity?.id) {
        await onDispute(payload.dispute.entity, new Date((createdAt || 0) * 1000 || Date.now()));
        return true;
      }
      return false;
  }
}
