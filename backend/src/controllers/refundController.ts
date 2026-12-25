import { Request, Response } from "express";
import { Types } from "mongoose";
import { Refund, type IRefund } from "../models/Refund.js";
import { Donation, type IDonation } from "../models/Donation.js";
import { LedgerEntry } from "../models/LedgerEntry.js";
import { Verification } from "../models/Verification.js";
import { getNextRefundNo, getNextTransactionNo, getCurrentFinancialYear } from "../utils/idGenerator.js";
import { RefundRefusedError, findRazorpayRefund, refundRazorpayPayment } from "../services/razorpayService.js";
import { getActor, logAudit } from "../services/auditService.js";
import { escapeRegex } from "../utils/escapeRegex.js";

const LOCK_MS = 2 * 60 * 1000;
const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN")}`;

/** The refund really happened: record it, update the donation, post the ledger and revoke the receipt if nothing is left. */
async function completeRefund(
  req: Request,
  donation: IDonation,
  refund: IRefund,
  razorpayRefundId: string | undefined,
  adminUser: string
): Promise<void> {
  refund.status = "processed";
  refund.approvedBy = adminUser;
  refund.failureReason = undefined;
  if (razorpayRefundId) refund.razorpayRefundId = razorpayRefundId;
  await refund.save();

  const done = await Refund.find({ donationId: donation._id, status: { $in: ["processed", "approved"] } }).select("amountPaise");
  const donPaise = donation.amountPaise || Math.round((donation.amount || 0) * 100);
  const isFullRefund = done.reduce((sum, r) => sum + r.amountPaise, 0) >= donPaise;
  donation.paymentStatus = isFullRefund ? "Refunded" : "Partially Refunded";
  await donation.save();

  await logAudit({
    req,
    action: "finance.refund:process",
    resourceType: "refund",
    resourceId: refund._id.toString(),
    after: { refundNo: refund.refundNo, donationId: donation._id.toString(), amountPaise: refund.amountPaise, reason: refund.reason },
    reason: `Refund ${refund.refundNo} processed by ${adminUser}`,
  });

  // Dual-entry Ledger Post: Reversal Debit
  try {
    const now = new Date();
    const idempotencyKey = `rfnd_debit_${refund.refundNo}`;
    if (!(await LedgerEntry.exists({ idempotencyKey }))) {
      await LedgerEntry.create({
        entryNo: await getNextTransactionNo(now.getFullYear()),
        effectiveDate: now,
        postedAt: now,
        fy: getCurrentFinancialYear(),
        month: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`,
        direction: "debit",
        amountPaise: refund.amountPaise,
        type: "refund",
        head: `Refund - ${donation.financialType || "Donation"}`,
        sourceType: "refund",
        sourceId: refund._id,
        workAreaId: donation.workAreaId || "GEN",
        initiativeId: donation.initiativeId,
        fundType: "general",
        paymentMethod: donation.paymentMode,
        idempotencyKey,
        createdBy: adminUser,
      });
    }
  } catch (ledgerErr) {
    console.warn("Refund ledger entry creation warning:", ledgerErr);
  }

  // Nothing left of the donation: its receipt and certificate no longer verify.
  if (isFullRefund) {
    await Verification.updateMany(
      { documentNo: { $in: [donation.receiptNo, donation.certificateNo].filter(Boolean) as string[] } },
      {
        status: "Revoked",
        "details.revokedAt": new Date(),
        "details.revocationReason": `Full refund processed under ${refund.refundNo}: ${refund.reason}`,
      }
    );
  }
}

/**
 * 1. Process Donation Refund (Full or Partial)
 *
 * An online donation counts as refunded only once Razorpay has accepted the refund. A refund that
 * Razorpay did not answer stays "requested"; the next attempt first asks Razorpay what became of it.
 */
export async function createRefund(req: Request, res: Response): Promise<void> {
  let lockedId: Types.ObjectId | null = null;
  try {
    const { donationId, amount, amountPaise } = req.body || {};
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";

    if (!donationId) {
      res.status(400).json({ success: false, message: "donationId is required." });
      return;
    }
    if (!reason) {
      res.status(400).json({ success: false, message: "Please give a reason for the refund." });
      return;
    }
    const given = (v: unknown) => v !== undefined && v !== null && v !== "";
    const askedPaise = given(amountPaise) ? Number(amountPaise) : given(amount) ? Math.round(Number(amount) * 100) : null;
    if (askedPaise !== null && (!Number.isInteger(askedPaise) || askedPaise <= 0)) {
      res.status(400).json({ success: false, message: "Enter a valid refund amount, more than zero." });
      return;
    }

    // One refund at a time per donation: a second click waits instead of paying twice.
    const donation = Types.ObjectId.isValid(String(donationId))
      ? await Donation.findOneAndUpdate(
          {
            _id: String(donationId),
            paymentStatus: { $in: ["Success", "Partially Refunded"] },
            approvalStatus: { $nin: ["submitted", "rejected"] },
            $or: [{ refundLockedAt: { $exists: false } }, { refundLockedAt: { $lt: new Date(Date.now() - LOCK_MS) } }],
          },
          { $set: { refundLockedAt: new Date() } },
          { new: true }
        )
      : null;
    if (!donation) {
      const found = Types.ObjectId.isValid(String(donationId)) ? await Donation.findById(String(donationId)) : null;
      if (!found) {
        res.status(404).json({ success: false, message: "Donation record not found." });
      } else if (found.paymentStatus === "Refunded") {
        res.status(400).json({ success: false, message: "This donation has already been fully refunded." });
      } else if (!["Success", "Partially Refunded"].includes(found.paymentStatus) || ["submitted", "rejected"].includes(found.approvalStatus || "")) {
        res.status(400).json({ success: false, message: "Only a received donation can be refunded. This one is not marked as received." });
      } else {
        res.status(409).json({
          success: false,
          message: "A refund for this donation is already being processed. Please wait two minutes, then refresh the list.",
        });
      }
      return;
    }
    lockedId = donation._id as Types.ObjectId;

    const actor = getActor(req);
    const adminUser = actor.name || actor.email || "finance_approver";
    const paymentId = donation.razorpayPaymentId || (/^pay_/.test(donation.transactionId || "") ? donation.transactionId : undefined);

    // An earlier attempt that Razorpay never answered: find out what happened before sending more money.
    if (paymentId) {
      const recovered: IRefund[] = [];
      for (const open of await Refund.find({ donationId: donation._id, status: "requested" })) {
        if (Date.now() - open.createdAt.getTime() < LOCK_MS) {
          res.status(409).json({
            success: false,
            message: `Razorpay may still be working on ${open.refundNo}. Please wait two minutes, then try again.`,
          });
          return;
        }
        let sent: { id: string } | null;
        try {
          sent = await findRazorpayRefund(paymentId, open.refundNo);
        } catch (err: any) {
          console.error("Refund lookup failed:", err?.error?.description || err?.message || err);
          res.status(502).json({
            success: false,
            message: `An earlier refund for this donation (${open.refundNo}) is not confirmed yet and Razorpay cannot be reached. Please try again in a few minutes.`,
          });
          return;
        }
        if (sent) {
          await completeRefund(req, donation, open, sent.id, adminUser);
          recovered.push(open);
        } else {
          open.status = "failed";
          open.failureReason = "Did not reach Razorpay";
          await open.save();
        }
      }
      if (recovered.length) {
        res.status(200).json({
          success: true,
          message: `The earlier refund ${recovered[0].refundNo} of ${rupees(recovered[0].amountPaise)} had gone through and is recorded now. Nothing more was refunded.`,
          refund: recovered[0],
        });
        return;
      }
    }

    const donPaise = donation.amountPaise || Math.round((donation.amount || 0) * 100);
    const existingRefunds = await Refund.find({
      donationId: donation._id,
      status: { $in: ["processed", "approved", "requested"] },
    });
    const remainingPaise = donPaise - existingRefunds.reduce((sum, r) => sum + r.amountPaise, 0);
    if (remainingPaise <= 0) {
      res.status(400).json({ success: false, message: "This donation has already been fully refunded." });
      return;
    }
    const targetPaise = askedPaise ?? remainingPaise;
    if (targetPaise > remainingPaise) {
      res.status(400).json({
        success: false,
        message: `Only ${rupees(remainingPaise)} of this donation can still be refunded.`,
      });
      return;
    }

    // Saved as "requested" before the money moves, so an attempt can never disappear.
    const refundNo = await getNextRefundNo(new Date().getFullYear());
    const refund = await Refund.create({
      refundNo,
      donationId: donation._id,
      amountPaise: targetPaise,
      reason,
      status: "requested",
      requestedBy: adminUser,
    });

    let razorpayRefundId: string | undefined;
    if (paymentId) {
      try {
        const gateway = await refundRazorpayPayment({
          paymentId,
          amountPaise: targetPaise,
          refundNo,
          notes: { receiptNo: donation.receiptNo, reason: reason.slice(0, 250) },
        });
        razorpayRefundId = gateway.id;
      } catch (err: any) {
        const refused = err instanceof RefundRefusedError;
        refund.status = refused ? "failed" : "requested";
        refund.failureReason = err?.message;
        await refund.save();
        res.status(502).json({
          success: false,
          message: refused
            ? `Razorpay did not accept the refund: ${err.message}. No money was returned and the donation is unchanged.`
            : `Razorpay did not confirm the refund (${refundNo}). Please try again in a few minutes: it is checked with Razorpay first, so the money cannot go twice.`,
        });
        return;
      }
    }

    await completeRefund(req, donation, refund, razorpayRefundId, adminUser);

    res.status(201).json({
      success: true,
      message: paymentId
        ? `Refund ${refundNo} of ${rupees(targetPaise)} sent through Razorpay.`
        : `Refund ${refundNo} of ${rupees(targetPaise)} recorded. This donation was not paid online, so return the money to the donor yourself.`,
      refund,
      donation: {
        id: donation._id,
        receiptNo: donation.receiptNo,
        paymentStatus: donation.paymentStatus,
        refundableRemainingRupees: (remainingPaise - targetPaise) / 100,
      },
    });
  } catch (error: any) {
    console.error("createRefund error:", error);
    res.status(500).json({ success: false, message: "The refund could not be completed. Please refresh the list before trying again." });
  } finally {
    if (lockedId) {
      await Donation.updateOne({ _id: lockedId }, { $unset: { refundLockedAt: 1 } }).catch((e) =>
        console.warn("Refund lock release failed:", e)
      );
    }
  }
}

/**
 * 2. List Refunds with Search, Status Filters & KPI Summary
 */
export async function listRefunds(req: Request, res: Response): Promise<void> {
  try {
    const { status, search, from, to, page = "1", limit = "20" } = req.query;

    const query: any = {};
    if (status && status !== "all") query.status = status;

    if (from || to) {
      query.createdAt = {};
      if (from) query.createdAt.$gte = new Date(String(from));
      if (to) query.createdAt.$lte = new Date(String(to));
    }

    const pageNum = Math.max(1, parseInt(String(page), 10) || 1);
    const limitNum = Math.max(1, Math.min(100, parseInt(String(limit), 10) || 20));
    const skip = (pageNum - 1) * limitNum;

    // Search requires matching refundNo or looking up donations by receiptNo / donorName
    if (search) {
      const searchRegex = new RegExp(escapeRegex(String(search).trim()), "i");
      const matchedDonations = await Donation.find({
        $or: [{ receiptNo: searchRegex }, { donorName: searchRegex }, { email: searchRegex }],
      }).select("_id");

      const donationIds = matchedDonations.map((d) => d._id);
      query.$or = [
        { refundNo: searchRegex },
        { reason: searchRegex },
        { donationId: { $in: donationIds } },
      ];
    }

    const [refunds, total] = await Promise.all([
      Refund.find(query)
        .populate("donationId")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum),
      Refund.countDocuments(query),
    ]);

    // Aggregate summary statistics
    const allRefunds = await Refund.find().select("amountPaise status");
    // Only money that really went back; refused and unconfirmed attempts are listed but not added up.
    const totalVolumePaise = allRefunds
      .filter((r) => r.status === "processed" || r.status === "approved")
      .reduce((sum, r) => sum + (r.amountPaise || 0), 0);
    const processedCount = allRefunds.filter((r) => r.status === "processed").length;
    const requestedCount = allRefunds.filter((r) => r.status === "requested").length;

    res.json({
      success: true,
      data: refunds,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        pages: Math.ceil(total / limitNum),
      },
      summary: {
        totalRefundedPaise: totalVolumePaise,
        totalRefundedRupees: totalVolumePaise / 100,
        refundCount: allRefunds.length,
        processedCount,
        requestedCount,
      },
    });
  } catch (error: any) {
    console.error("listRefunds error:", error);
    res.status(500).json({ success: false, message: "Failed to list refunds", error: error.message });
  }
}

/**
 * 3. Get Single Refund Details
 */
export async function getRefundById(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const refund = await Refund.findById(id).populate("donationId");

    if (!refund) {
      res.status(404).json({ success: false, message: "Refund record not found" });
      return;
    }

    res.json({ success: true, data: refund });
  } catch (error: any) {
    console.error("getRefundById error:", error);
    res.status(500).json({ success: false, message: "Failed to fetch refund details", error: error.message });
  }
}

