import { Request, Response } from "express";
import { Donation, type IDonation } from "../models/Donation.js";
import { Patient } from "../models/Patient.js";
import { Verification } from "../models/Verification.js";
import { LedgerEntry } from "../models/LedgerEntry.js";
import {
  generateReceiptNumber,
  getNextReceiptNumber,
  getNextReceiptNo,
  getNextTransactionNo,
  getCurrentFinancialYear,
  financialYearOf,
  monthKeyOf,
} from "../utils/idGenerator.js";
import { Types } from "mongoose";
import {
  inferIncomeHead,
  isIncomeHead,
  isOffice,
  normalizeWorkArea,
} from "../config/financeTaxonomy.js";
import { checkSeparationOfDuties } from "../services/separationOfDuties.js";
import type { RbacRequest } from "../middlewares/rbac.js";
import { keepAlive } from "../utils/keepAlive.js";
import { isEmailConfigured, sendReceiptEmail, sendAdminInboundNotificationEmail } from "../services/emailService.js";
import { invalidateCache } from "../middlewares/cache.js";
import { COUNTED_DONATIONS, accountRecords, donationPersonName, donationVisibility, maskName, realEmail } from "../services/accountService.js";
import { groupDonationsByDonor } from "../services/communityDirectoryService.js";
import { generateReceiptPdfBuffer } from "../services/receiptPdfService.js";
import { projectDonor } from "../utils/piiFilter.js";
import { readPagination, paginationMeta } from "../utils/pagination.js";
import { getActor, logAudit } from "../services/auditService.js";
import { escapeRegex } from "../utils/escapeRegex.js";
import { isValidPan } from "../utils/pan.js";

function maskEmail(email: string): string {
  if (!email || !email.includes("@")) return "***";
  const [user, domain] = email.split("@");
  if (user.length <= 2) return `*@${domain}`;
  return `${user[0]}***${user[user.length - 1]}@${domain}`;
}

function maskPhone(phone: string): string {
  if (!phone || phone.length < 4) return "****";
  return `******${phone.slice(-4)}`;
}

function maskPan(pan?: string): string {
  if (!pan || pan.length < 5) return "*****";
  return `${pan.slice(0, 5)}****${pan.slice(-1)}`;
}

export async function createDonation(req: Request, res: Response): Promise<void> {
  try {
    const {
      donorName,
      donorType,
      email,
      phone,
      countryCode,
      address,
      city,
      state,
      pincode,
      financialType,
      frequency,
      amount,
      taxExemption,
      pan,
      patientSlug,
      paymentMode,
    } = req.body;

    const trimmedName = typeof donorName === "string" ? donorName.trim() : "";
    const trimmedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    const trimmedPhone = typeof phone === "string" ? phone.trim().replace(/[\s-]/g, "") : "";

    if (!trimmedName || !trimmedEmail || !trimmedPhone || !amount || !financialType) {
      res.status(400).json({ success: false, message: "Missing required donation fields" });
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(trimmedEmail)) {
      res.status(400).json({ success: false, message: "A valid email address is required" });
      return;
    }

    const phoneRegex = /^[0-9+]{8,15}$/;
    if (!phoneRegex.test(trimmedPhone)) {
      res.status(400).json({ success: false, message: "A valid contact phone number is required" });
      return;
    }

    if (taxExemption && !isValidPan(pan)) {
      res.status(400).json({ success: false, message: "A valid 10-character PAN is required for 80G tax exemption" });
      return;
    }

    const receiptNo = await getNextReceiptNumber();
    const certificateNo = receiptNo.replace(/RCPT|REC/i, "CERT");
    const isPublicConsent = req.body.websiteConsent === "Yes" || Boolean(req.body.isPublicConsent);

    const donation = new Donation({
      receiptNo,
      certificateNo,
      donorName: trimmedName,
      donorType: donorType || "Individual",
      email: trimmedEmail,
      phone: trimmedPhone,
      countryCode: countryCode || "+91",
      address: address || (city ? `${city}, ${state || ""} - ${pincode || ""}`.trim() : "Online Supporter"),
      city: city || "Not Specified",
      state: state || "Not Specified",
      pincode: pincode || "000000",
      financialType,
      frequency: frequency || "One Time",
      amount: Number(amount),
      taxExemption: Boolean(taxExemption),
      pan: pan ? pan.toUpperCase() : undefined,
      donorPhotoUrl: req.body.donorPhotoUrl,
      patientSlug,
      paymentMode: paymentMode || "Online",
      paymentStatus: "Success", // In sandbox/mock or after gateway capture
      websiteConsent: req.body.websiteConsent || "Yes",
      isPublicConsent,
    });

    await donation.save();

    // Automatically post to append-only LedgerEntry
    try {
      const fy = getCurrentFinancialYear();
      const now = new Date();
      const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
      const ledgerEntryNo = await getNextTransactionNo();
      const amountInPaise = Math.round(Number(amount) * 100);
      await LedgerEntry.create({
        entryNo: ledgerEntryNo,
        effectiveDate: now,
        postedAt: now,
        fy,
        month,
        direction: "credit",
        amountPaise: amountInPaise,
        type: "donation",
        head: financialType || "General Donation",
        sourceType: "donation",
        sourceId: donation._id,
        workAreaId: req.body.workAreaId || "HLT",
        fundType: req.body.fundType || "general",
        paymentMethod: paymentMode || "Online",
        idempotencyKey: `don_rcpt_${receiptNo}`,
        createdBy: "donation_controller",
      });
    } catch (ledgerErr) {
      console.warn("Ledger entry recording warning in createDonation:", ledgerErr);
    }

    // If donation was for an urgent patient, increment raisedAmount and donorsCount
    if (patientSlug) {
      await Patient.findOneAndUpdate(
        { slug: patientSlug },
        { $inc: { raisedAmount: Number(amount), donorsCount: 1 } }
      );
    }

    // Auto-create document verification record for this receipt
    await Verification.findOneAndUpdate(
      { documentNo: receiptNo },
      {
        documentNo: receiptNo,
        documentType: "donation_receipt",
        title: `80G Donation Receipt - ${financialType}`,
        issuedTo: donorName,
        issueDate: new Date(),
        status: "Verified",
        details: {
          amount: Number(amount),
          pan: pan ? pan.toUpperCase() : undefined,
          financialType,
          receiptNo,
          certificateNo,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    // Auto-create document verification record for Donor Certificate
    await Verification.findOneAndUpdate(
      { documentNo: certificateNo },
      {
        documentNo: certificateNo,
        documentType: "programme_certificate",
        title: `Donor Appreciation Certificate - ${financialType}`,
        issuedTo: donorName,
        issueDate: new Date(),
        status: "Verified",
        details: {
          amount: Number(amount),
          financialType,
          receiptNo,
          certificateNo,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    invalidateCache("community");

    // Dispatch Official 80G Donation Receipt Email with PDF Attachment (Async, Non-blocking)
    if (trimmedEmail) {
      keepAlive(sendReceiptEmail(trimmedEmail, {
        donorName: trimmedName,
        donorType: donorType || "Individual",
        email: trimmedEmail,
        phone: trimmedPhone,
        address: donation.address,
        city: donation.city,
        state: donation.state,
        pincode: donation.pincode,
        receiptNo,
        amount: Number(amount),
        cause: financialType,
        paymentMode: donation.paymentMode,
        pan: donation.pan,
        taxExemption: donation.taxExemption,
        transactionId: donation.transactionId,
        createdAt: donation.createdAt,
        certificateNo: donation.certificateNo,
        donationRef: donation.donationNo?.startsWith("ISLAH-DON") ? donation.donationNo : undefined,
        frequency: donation.frequency,
        purpose: typeof donation.metadata?.purpose === "string" ? donation.metadata.purpose : undefined,
      }).then(async (sent) => {
        if (sent) await Donation.updateOne({ _id: donation._id }, { $set: { receiptEmailSentAt: new Date() } });
      }))
        .catch((e) => console.warn("Donation receipt email dispatch failed:", e));

      // Admin Alert
      sendAdminInboundNotificationEmail(`New Donation: ₹${Number(amount).toLocaleString("en-IN")} from ${trimmedName}`, {
        department: "donation",
        category: "Donation",
        title: `Donation Received - Receipt #${receiptNo}`,
        items: [
          { label: "Donor Name", value: trimmedName },
          { label: "Amount", value: `₹${Number(amount).toLocaleString("en-IN")}` },
          { label: "Cause / Purpose", value: financialType },
          { label: "Payment Mode", value: donation.paymentMode },
          { label: "80G Tax Exemption", value: donation.pan ? `Claimed (PAN: ${donation.pan})` : "General Contribution" },
          { label: "Receipt No", value: receiptNo },
        ],
      }).catch((e) => console.warn("Admin donation alert failed:", e));
    }

    res.status(201).json({
      success: true,
      message: "Donation recorded successfully",
      receipt: donation,
    });
  } catch (error) {
    console.error("createDonation error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
}

/** Signed-in staff who may see donations. A member's or donor's own login is not a staff login. */
function staffMaySeeDonations(req: Request): boolean {
  const permissions = (req as RbacRequest).adminUser?.permissionsSet;
  return Boolean(permissions && ["*", "finance.donation:view", "finance.receipt:view"].some((p) => permissions.has(p)));
}

/** Unapproved manual entries, unfinished and failed payments have no valid receipt. */
function hasReceipt(donation: Pick<IDonation, "approvalStatus" | "paymentStatus">): boolean {
  return (
    !["submitted", "rejected"].includes(donation.approvalStatus || "") &&
    !["Pending", "Failed"].includes(donation.paymentStatus)
  );
}

export async function getDonationByReceiptNo(req: Request, res: Response): Promise<void> {
  try {
    const { receiptNo } = req.params;
    const donation = await Donation.findOne({ receiptNo });

    if (!donation || !hasReceipt(donation)) {
      res.status(404).json({ success: false, message: "Donation receipt not found" });
      return;
    }

    if (staffMaySeeDonations(req)) {
      res.json({ success: true, receipt: donation, isFullAdminAccess: true });
      return;
    }

    // Mask sensitive PII for unauthenticated public lookups
    const maskedReceipt = {
      receiptNo: donation.receiptNo,
      donorName: donationVisibility(donation) === "public" ? donation.donorName : maskName(donation.donorName),
      donorType: donation.donorType,
      email: maskEmail(donation.email),
      phone: maskPhone(donation.phone),
      countryCode: donation.countryCode,
      city: donation.city,
      state: donation.state,
      financialType: donation.financialType,
      amount: donation.amount,
      taxExemption: donation.taxExemption,
      pan: donation.pan ? maskPan(donation.pan) : undefined,
      paymentMode: donation.paymentMode,
      paymentStatus: donation.paymentStatus,
      createdAt: donation.createdAt,
    };

    res.json({ success: true, receipt: maskedReceipt, isFullAdminAccess: false });
  } catch (error) {
    console.error("getDonationByReceiptNo error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
}

export async function listDonations(req: Request, res: Response): Promise<void> {
  try {
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 20));
    const skip = (page - 1) * limit;

    const filter: any = {};
    if (req.query.taxExemption === "true") {
      filter.taxExemption = true;
    } else if (req.query.taxExemption === "false") {
      filter.taxExemption = false;
    }

    if (req.query.paymentStatus && req.query.paymentStatus !== "all") {
      filter.paymentStatus = req.query.paymentStatus;
    }

    if (req.query.paymentMode && req.query.paymentMode !== "all") {
      filter.paymentMode = { $regex: new RegExp(`^${escapeRegex(String(req.query.paymentMode))}$`, "i") };
    }

    if (req.query.workAreaId && req.query.workAreaId !== "all") {
      filter.workAreaId = String(req.query.workAreaId).toUpperCase();
    }

    if (req.query.from || req.query.to) {
      filter.createdAt = {};
      if (req.query.from) {
        const fromDate = new Date(req.query.from as string);
        fromDate.setHours(0, 0, 0, 0);
        filter.createdAt.$gte = fromDate;
      }
      if (req.query.to) {
        const toDate = new Date(req.query.to as string);
        toDate.setHours(23, 59, 59, 999);
        filter.createdAt.$lte = toDate;
      }
    } else if (req.query.fy && req.query.fy !== "all") {
      const parts = String(req.query.fy).split("-");
      const startYear = parseInt(parts[0], 10);
      if (!isNaN(startYear)) {
        filter.createdAt = {
          $gte: new Date(startYear, 3, 1, 0, 0, 0, 0),
          $lte: new Date(startYear + 1, 2, 31, 23, 59, 59, 999),
        };
      }
    }

    if (req.query.search) {
      const q = escapeRegex(String(req.query.search).trim());
      filter.$or = [
        { donorName: { $regex: q, $options: "i" } },
        { email: { $regex: q, $options: "i" } },
        { phone: { $regex: q, $options: "i" } },
        { pan: { $regex: q, $options: "i" } },
        { receiptNo: { $regex: q, $options: "i" } },
        { transactionId: { $regex: q, $options: "i" } },
        { razorpayPaymentId: { $regex: q, $options: "i" } },
        { razorpayOrderId: { $regex: q, $options: "i" } },
      ];
    }

    const [donations, total, stats] = await Promise.all([
      Donation.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Donation.countDocuments(filter),
      Donation.aggregate([
        { $match: filter },
        {
          $group: {
            _id: null,
            totalAmount: { $sum: "$amount" },
            successCount: {
              $sum: { $cond: [{ $eq: ["$paymentStatus", "Success"] }, 1, 0] },
            },
            pendingCount: {
              $sum: { $cond: [{ $eq: ["$paymentStatus", "Pending"] }, 1, 0] },
            },
            failedCount: {
              $sum: { $cond: [{ $eq: ["$paymentStatus", "Failed"] }, 1, 0] },
            },
          },
        },
      ]),
    ]);

    const statSummary = stats[0] || {
      totalAmount: 0,
      successCount: 0,
      pendingCount: 0,
      failedCount: 0,
    };

    const user = (req as any).adminUser;
    const canViewPii = user?.permissionsSet?.has("*") || user?.permissionsSet?.has("finance.donation:view_pii");
    const projectedDonations = donations.map((d: any) => projectDonor(d, canViewPii));

    res.json({
      success: true,
      data: projectedDonations,
      stats: statSummary,
      pagination: { total, page, limit, pages: Math.ceil(total / limit) || 1 },
    });
  } catch (error) {
    console.error("listDonations error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
}

/**
 * Donation receipt as PDF: for finance staff, or for the donor who is signed in to My Account.
 * It carries the donor's phone, address and PAN, and receipt numbers are easy to guess.
 */
export async function downloadReceiptPdf(req: Request, res: Response): Promise<void> {
  try {
    const { receiptNo } = req.params;
    let donation: IDonation | null | undefined;
    if (staffMaySeeDonations(req)) {
      donation = await Donation.findOne({ receiptNo });
    } else {
      const own = await accountRecords(req);
      if (!own) {
        res.status(401).json({ success: false, message: "Please sign in to download this receipt." });
        return;
      }
      donation = own.donations.find((d) => d.receiptNo === receiptNo);
    }

    if (!donation || !hasReceipt(donation)) {
      res.status(404).json({ success: false, message: "Donation receipt not found" });
      return;
    }

    const pdfBuffer = await generateReceiptPdfBuffer({
      receiptNo: donation.receiptNo,
      donorName: donation.donorName,
      donorType: donation.donorType,
      email: donation.email,
      phone: donation.phone,
      address: donation.address,
      city: donation.city,
      state: donation.state,
      pincode: donation.pincode,
      amount: donation.amount,
      financialType: donation.financialType,
      frequency: donation.frequency,
      paymentMode: donation.paymentMode,
      transactionId: donation.transactionId,
      pan: donation.pan,
      taxExemption: donation.taxExemption,
      createdAt: donation.createdAt,
    });

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="ISLAH_Receipt_${donation.receiptNo.replace(/[^\w-]+/g, "-")}.pdf"`
    );
    res.setHeader("Content-Length", pdfBuffer.length);
    res.status(200).send(pdfBuffer);
  } catch (error: any) {
    console.error("downloadReceiptPdf error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to generate receipt PDF",
      error: error.message,
    });
  }
}

/**
 * Re-sends official 80G receipt email to donor
 */
export async function resendReceiptEmail(req: Request, res: Response): Promise<void> {
  try {
    const { receiptNo } = req.params;
    const donation = await Donation.findOne({ receiptNo });

    if (!donation || !["Success", "Partially Refunded"].includes(donation.paymentStatus)) {
      res.status(404).json({ success: false, message: "Donation receipt not found" });
      return;
    }

    const email = realEmail(donation.email);
    if (!email) {
      res.status(400).json({ success: false, message: "No email address on record for this donation" });
      return;
    }
    if (!isEmailConfigured()) {
      res.status(503).json({
        success: false,
        message: "The receipt was not sent: email is not set up on this website yet. Download the PDF and share it with the donor.",
      });
      return;
    }

    const sent = await sendReceiptEmail(email, {
      donorName: donation.donorName,
      donorType: donation.donorType || "Individual",
      email: donation.email,
      phone: donation.phone,
      address: donation.address,
      city: donation.city,
      state: donation.state,
      pincode: donation.pincode,
      receiptNo: donation.receiptNo,
      amount: donation.amount,
      cause: donation.financialType,
      paymentMode: donation.paymentMode,
      pan: donation.pan,
      taxExemption: donation.taxExemption,
      transactionId: donation.transactionId,
      createdAt: donation.createdAt,
      certificateNo: donation.certificateNo,
      donationRef: donation.donationNo?.startsWith("ISLAH-DON") ? donation.donationNo : undefined,
      frequency: donation.frequency,
      purpose: typeof donation.metadata?.purpose === "string" ? donation.metadata.purpose : undefined,
    });
    if (!sent) {
      res.status(502).json({
        success: false,
        message: `The email to ${email} could not be sent. Please try again, or download the PDF and share it.`,
      });
      return;
    }
    await Donation.updateOne({ _id: donation._id }, { $set: { receiptEmailSentAt: new Date() } });

    res.json({
      success: true,
      message: `Receipt #${donation.receiptNo} sent successfully to ${email}`,
    });
  } catch (error: any) {
    console.error("resendReceiptEmail error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to send receipt email",
      error: error.message,
    });
  }
}

/**
 * Manual income entry (POST /api/finance/donations/manual)
 *
 * Maker step of the maker-checker flow from the financial reporting spec: the entry is
 * saved as "submitted" with no receipt number, ledger posting or email. A different
 * finance user approves it (reviewManualDonation) once the cash is counted or the cheque
 * has cleared; only then does it count as income.
 */
export async function createManualDonation(req: Request, res: Response): Promise<void> {
  try {
    const {
      donorName,
      donorType = "Individual",
      email,
      phone,
      countryCode = "+91",
      address,
      city,
      state,
      pincode,
      amount,
      paymentMode = "Cash",
      paymentReference,
      workAreaId,
      initiativeId,
      financialType = "General Donation",
      incomeHead,
      office,
      receivedDate,
      taxExemption = true,
      pan,
      notes,
      isPublicConsent = false,
    } = req.body;

    const amountNum = Number(amount);
    if (!donorName || !Number.isFinite(amountNum) || amountNum < 1) {
      res.status(400).json({ success: false, message: "Donor name and a valid amount are required" });
      return;
    }
    if (!["Cash", "Cheque", "Bank Transfer"].includes(paymentMode)) {
      res.status(400).json({ success: false, message: "Payment mode must be Cash, Cheque or Bank Transfer" });
      return;
    }
    if (paymentMode !== "Cash" && !String(paymentReference || "").trim()) {
      res.status(400).json({ success: false, message: "Cheque number or bank reference (UTR) is required" });
      return;
    }
    if (incomeHead && !isIncomeHead(incomeHead)) {
      res.status(400).json({ success: false, message: "Unknown income head" });
      return;
    }
    if (office && !isOffice(office)) {
      res.status(400).json({ success: false, message: "Unknown office" });
      return;
    }
    if (taxExemption && pan && !isValidPan(pan)) {
      res.status(400).json({ success: false, message: "Invalid PAN. Must be 10 characters: 5 letters, 4 digits, 1 letter (e.g. ABCPE1234F)" });
      return;
    }

    const actor = getActor(req);
    const submittedBy = actor.email || actor.name || "finance_staff";
    const amountPaise = Math.round(amountNum * 100);
    const received = receivedDate ? new Date(receivedDate) : new Date();
    if (Number.isNaN(received.getTime()) || received.getTime() > Date.now() + 86400000) {
      res.status(400).json({ success: false, message: "Received date is invalid or in the future" });
      return;
    }

    const donation = new Donation({
      // Real receipt number is only issued on approval; this placeholder never reaches a donor.
      receiptNo: `PENDING-${new Types.ObjectId().toHexString()}`,
      transactionId: String(paymentReference || "").trim() || `MAN-${Date.now()}`,
      donorName: String(donorName).trim(),
      donorType,
      email: String(email || "offline-donor@islahwelfare.org").trim().toLowerCase(),
      phone: String(phone || "0000000000").trim(),
      countryCode,
      address,
      city,
      state,
      pincode,
      financialType,
      incomeHead: incomeHead || inferIncomeHead({ donorType, financialType }),
      office: office || undefined,
      receivedDate: received,
      amount: amountNum,
      amountPaise,
      grossPaise: amountPaise,
      feePaise: 0,
      netPaise: amountPaise,
      workAreaId: normalizeWorkArea(workAreaId),
      initiativeId,
      source: paymentMode === "Cash" ? "cash" : paymentMode === "Cheque" ? "cheque" : "bank_transfer",
      taxExemption: Boolean(taxExemption),
      pan: pan ? String(pan).toUpperCase() : undefined,
      paymentMode,
      paymentStatus: "Pending",
      approvalStatus: "submitted",
      submittedBy,
      websiteConsent: isPublicConsent ? "Yes" : "No",
      isPublicConsent: Boolean(isPublicConsent),
      notes,
    });

    await donation.save();

    await logAudit({
      req,
      action: "finance.donation:create",
      resourceType: "donation",
      resourceId: donation._id.toString(),
      after: { donorName, amount: amountNum, paymentMode, incomeHead: donation.incomeHead, approvalStatus: "submitted" },
      reason: `Manual income entry submitted by ${submittedBy}`,
    });

    res.status(201).json({
      success: true,
      message: "Income entry submitted. Another finance user must approve it before a receipt is issued.",
      data: donation,
    });
  } catch (error: any) {
    console.error("createManualDonation error:", error);
    res.status(500).json({ success: false, message: "Failed to record manual income entry" });
  }
}

/**
 * Manual entries awaiting approval (GET /api/finance/donations/pending-approval)
 */
export async function listPendingManualDonations(req: Request, res: Response): Promise<void> {
  try {
    const status = req.query.status === "rejected" ? "rejected" : "submitted";
    const data = await Donation.find({ approvalStatus: status })
      .sort({ createdAt: -1 })
      .limit(100)
      .select("donorName donorType amount paymentMode transactionId financialType incomeHead office workAreaId receivedDate submittedBy approval notes createdAt")
      .lean();
    res.json({ success: true, data });
  } catch (error: any) {
    console.error("listPendingManualDonations error:", error);
    res.status(500).json({ success: false, message: "Failed to load pending income entries" });
  }
}

/**
 * Checker step (POST /api/finance/donations/:id/review) — body { action: "approve" | "reject", comments }
 * Approval issues the receipt number, posts the ledger credit and sends the receipt.
 */
export async function reviewManualDonation(req: Request, res: Response): Promise<void> {
  try {
    const { action, comments } = req.body || {};
    if (action !== "approve" && action !== "reject") {
      res.status(400).json({ success: false, message: "Action must be approve or reject" });
      return;
    }
    const actor = getActor(req);
    const reviewer = actor.email || actor.name || "finance_approver";

    const existing = await Donation.findById(req.params.id).select("approvalStatus submittedBy").lean();
    if (!existing || existing.approvalStatus !== "submitted") {
      res.status(409).json({ success: false, message: "This entry is not awaiting approval" });
      return;
    }
    const sod = checkSeparationOfDuties(action, actor, { submittedBy: existing.submittedBy }, req.body.breakGlassReason);
    if (!sod.allowed) {
      res.status(403).json({ success: false, message: sod.reason });
      return;
    }

    if (action === "reject") {
      if (!String(comments || "").trim()) {
        res.status(400).json({ success: false, message: "Give a reason for rejecting this entry" });
        return;
      }
      const rejected = await Donation.findOneAndUpdate(
        { _id: req.params.id, approvalStatus: "submitted" },
        { $set: { approvalStatus: "rejected", paymentStatus: "Failed", approval: { by: reviewer, at: new Date(), comments } } },
        { new: true }
      );
      if (!rejected) {
        res.status(409).json({ success: false, message: "This entry was already reviewed" });
        return;
      }
      await logAudit({
        req,
        action: "finance.donation:reject",
        resourceType: "donation",
        resourceId: rejected._id.toString(),
        severity: "warning",
        reason: comments,
      });
      res.json({ success: true, message: "Income entry rejected", data: rejected });
      return;
    }

    // Approve: claim the entry atomically first so two approvers can never post it twice.
    const received = new Date();
    const claimed = await Donation.findOneAndUpdate(
      { _id: req.params.id, approvalStatus: "submitted" },
      { $set: { approvalStatus: "approved", approval: { by: reviewer, at: received, comments } } },
      { new: true }
    );
    if (!claimed) {
      res.status(409).json({ success: false, message: "This entry was already reviewed" });
      return;
    }

    const receivedOn = claimed.receivedDate || claimed.createdAt;
    const receiptNo = await getNextReceiptNo(receivedOn.getFullYear());
    const certificateNo = `CERT-${receivedOn.getFullYear()}-${receiptNo.replace(/\D/g, "").slice(-5)}`;
    claimed.receiptNo = receiptNo;
    claimed.donationNo = receiptNo;
    claimed.certificateNo = certificateNo;
    claimed.paymentStatus = "Success";
    await claimed.save();

    try {
      await LedgerEntry.create({
        entryNo: await getNextTransactionNo(receivedOn.getFullYear()),
        effectiveDate: receivedOn,
        postedAt: new Date(),
        fy: financialYearOf(receivedOn),
        month: monthKeyOf(receivedOn),
        direction: "credit",
        amountPaise: claimed.amountPaise || Math.round(claimed.amount * 100),
        type: "manual_income",
        head: claimed.incomeHead || claimed.financialType,
        sourceType: "income",
        sourceId: claimed._id,
        workAreaId: claimed.workAreaId,
        initiativeId: claimed.initiativeId,
        fundType: claimed.workAreaId && claimed.workAreaId !== "GEN" ? "restricted" : "general",
        paymentMethod: claimed.paymentMode,
        idempotencyKey: `man_don_${claimed._id}`,
        createdBy: reviewer,
      });
    } catch (ledgerErr: any) {
      if (ledgerErr?.code !== 11000) console.warn("Manual income ledger post warning:", ledgerErr);
    }

    const financialType = claimed.financialType;
    await Verification.findOneAndUpdate(
      { documentNo: receiptNo },
      {
        documentNo: receiptNo,
        documentType: "donation_receipt",
        title: `80G Donation Receipt - ${financialType}`,
        issuedTo: claimed.donorName,
        issueDate: receivedOn,
        status: "Verified",
        details: { amount: claimed.amount, financialType, receiptNo, pan: claimed.pan, paymentMode: claimed.paymentMode },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    const email = realEmail(claimed.email);
    if (email) {
      keepAlive(sendReceiptEmail(email, {
        donorName: claimed.donorName,
        donorType: claimed.donorType,
        email,
        phone: claimed.phone,
        address: claimed.address,
        city: claimed.city,
        state: claimed.state,
        pincode: claimed.pincode,
        receiptNo,
        amount: claimed.amount,
        cause: financialType,
        paymentMode: claimed.paymentMode,
        pan: claimed.pan,
        taxExemption: Boolean(claimed.taxExemption),
        transactionId: claimed.transactionId,
        createdAt: claimed.createdAt,
        certificateNo,
        frequency: claimed.frequency,
      }).then(async (sent) => {
        if (sent) await Donation.updateOne({ _id: claimed._id }, { $set: { receiptEmailSentAt: new Date() } });
      }))
        .catch((e) => console.warn("Manual income receipt email error:", e));
    }

    await logAudit({
      req,
      action: "finance.donation:approve",
      resourceType: "donation",
      resourceId: claimed._id.toString(),
      after: { receiptNo, amount: claimed.amount, incomeHead: claimed.incomeHead },
      reason: comments || `Manual income approved by ${reviewer}`,
    });

    res.json({ success: true, message: `Income approved. Receipt #${receiptNo} issued.`, data: claimed });
  } catch (error: any) {
    console.error("reviewManualDonation error:", error);
    res.status(500).json({ success: false, message: "Failed to review income entry" });
  }
}

/**
 * List Receipts & Acknowledgements (GET /api/finance/receipts)
 */
export async function listReceipts(req: Request, res: Response): Promise<void> {
  try {
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 20));
    const skip = (page - 1) * limit;

    const filter: any = {
      receiptNo: { $exists: true, $ne: null },
      // Manual entries get a real receipt only once approved.
      approvalStatus: { $nin: ["submitted", "rejected"] },
    };

    if (req.query.search) {
      const q = escapeRegex(String(req.query.search).trim());
      filter.$or = [
        { receiptNo: { $regex: q, $options: "i" } },
        { certificateNo: { $regex: q, $options: "i" } },
        { donorName: { $regex: q, $options: "i" } },
        { email: { $regex: q, $options: "i" } },
        { pan: { $regex: q, $options: "i" } },
      ];
    }

    if (req.query.taxExemption === "true") {
      filter.taxExemption = true;
    }

    // Totals for the summary cards (all receipts, not just this search), only with the first page.
    const issued: Record<string, any> = { receiptNo: { $exists: true, $ne: null }, approvalStatus: { $nin: ["submitted", "rejected"] } };
    const summaryPromise =
      page === 1
        ? Promise.all([
            Donation.countDocuments(issued),
            Donation.countDocuments({ ...issued, taxExemption: true }),
            Donation.countDocuments({ ...issued, receiptEmailSentAt: { $exists: true } }),
          ]).then(([totalIssued, with80G, emailed]) => ({ totalIssued, with80G, emailed }))
        : Promise.resolve(null);

    const [donations, total, summary] = await Promise.all([
      Donation.find(filter)
        .select("receiptNo certificateNo donorName email phone amount financialType taxExemption pan paymentMode paymentStatus createdAt receiptEmailSentAt")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Donation.countDocuments(filter),
      summaryPromise,
    ]);

    const formatted = donations.map((d) => ({
      receiptNo: d.receiptNo,
      certificateNo: d.certificateNo || `CERT-${d.receiptNo}`,
      donorName: d.donorName,
      email: d.email,
      phone: d.phone,
      issueDate: new Date(d.createdAt).toISOString().split("T")[0],
      amount: d.amount,
      cause: d.financialType,
      taxExemption: d.taxExemption,
      pan: d.pan,
      // Only receipts whose email was actually sent (the send is recorded on the donation).
      deliveryStatus: (d as any).receiptEmailSentAt ? "Sent" : "Not sent",
      verificationStatus: "Verified",
    }));

    res.json({
      success: true,
      data: formatted,
      pagination: { total, page, limit, pages: Math.ceil(total / limit) || 1 },
      summary,
    });
  } catch (error: any) {
    console.error("listReceipts error:", error);
    res.status(500).json({ success: false, message: "Failed to list receipts", error: error.message });
  }
}


// ─── Donor directory (one row per donor, not per donation) ──────────────────

const donorDirectoryCache = new Map<string, { at: number; body: unknown }>();
const DONOR_CACHE_MS = 60_000;

/**
 * Donors with totals: records with the same mobile number or email are one donor.
 * Contact details are masked unless the viewer can see finance records.
 * One aggregation with $facet for the page and the total; cached for a minute.
 */
export async function listDonors(req: Request, res: Response): Promise<void> {
  try {
    const paging = readPagination(req) || { page: 1, limit: 25, skip: 0 };
    const search = String(req.query.search || "").trim().slice(0, 80);
    const sort = req.query.sort === "recent" ? "recent" : "total";
    const consent = req.query.consent === "public";
    const permissions = (req as any).adminUser?.permissionsSet as Set<string> | undefined;
    const canSeeContact = Boolean(permissions?.has("*") || permissions?.has("finance.donation:view"));

    const cacheKey = JSON.stringify([paging.page, paging.limit, search, sort, consent, canSeeContact]);
    const hit = donorDirectoryCache.get(cacheKey);
    if (hit && Date.now() - hit.at < DONOR_CACHE_MS) {
      res.json(hit.body);
      return;
    }

    // One row per person (same mobile number or email), with everything they gave added up.
    const donations: any[] = await Donation.find(COUNTED_DONATIONS)
      .select("donorName donorType email phone city state amount createdAt isPublicConsent pan metadata.fullName metadata.recognition")
      .lean();
    const known = (v: unknown) => (v && v !== "Not Specified" ? String(v) : "");
    const q = search.toLowerCase();
    const donors = groupDonationsByDonor(donations)
      .map((gifts) => {
        const last = gifts[gifts.length - 1];
        return {
          key: String(gifts[0]._id),
          donorName: donationPersonName(last) || last.donorName,
          donorType: last.donorType,
          email: last.email,
          phone: last.phone,
          city: known(last.city),
          state: known(last.state),
          totalAmount: gifts.reduce((sum, d) => sum + (Number(d.amount) || 0), 0),
          donations: gifts.length,
          firstDonationAt: gifts[0].createdAt,
          lastDonationAt: last.createdAt,
          publicConsent: gifts.some((d) => donationVisibility(d) === "public"),
          hasPan: gifts.some((d) => Boolean(d.pan)),
        };
      })
      .filter((d) => !consent || d.publicConsent)
      .filter((d) => !q || [d.donorName, d.email, d.city].some((v) => String(v || "").toLowerCase().includes(q)))
      .sort((a, b) =>
        sort === "recent" ? +new Date(b.lastDonationAt) - +new Date(a.lastDonationAt) : b.totalAmount - a.totalAmount
      );

    const data = donors.slice(paging.skip, paging.skip + paging.limit).map((d) => ({
      ...d,
      email: canSeeContact ? d.email : maskEmail(d.email),
      phone: canSeeContact ? d.phone : maskPhone(d.phone),
    }));
    const body = {
      success: true,
      data,
      summary: {
        donors: donors.length,
        totalAmount: donors.reduce((sum, d) => sum + d.totalAmount, 0),
        repeatDonors: donors.filter((d) => d.donations > 1).length,
      },
      pagination: paginationMeta(paging as any, donors.length),
    };
    donorDirectoryCache.set(cacheKey, { at: Date.now(), body });
    if (donorDirectoryCache.size > 200) donorDirectoryCache.clear();
    res.json(body);
  } catch (error) {
    console.error("listDonors error:", error);
    res.status(500).json({ success: false, message: "Failed to load donor directory." });
  }
}
