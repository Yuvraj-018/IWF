import { Request, Response } from "express";
import {
  createRazorpayOrder,
  verifyRazorpaySignature,
  verifyWebhookSignature,
} from "../services/razorpayService.js";
import { RAZORPAY_CONFIG, razorpayInstance } from "../config/razorpay.js";
import { Donation } from "../models/Donation.js";
import { Member, MemberCategory } from "../models/Member.js";
import { Patient } from "../models/Patient.js";
import { Verification } from "../models/Verification.js";
import { PaymentEvent } from "../models/PaymentEvent.js";
import { LedgerEntry } from "../models/LedgerEntry.js";
import { sendReceiptEmail, sendMembershipCardEmail } from "../services/emailService.js";
import { syncToCommunityDirectory } from "../services/directorySyncService.js";
import {
  generateReceiptNumber,
  generateMemberNumber,
  getNextReceiptNumber,
  getNextDonationReference,
  getNextMemberNumber,
  getNextReceiptNo,
  getNextTransactionNo,
  getCurrentFinancialYear,
} from "../utils/idGenerator.js";
import {
  calculateMembershipExpiry,
  calculateMembershipRenewalExpiry,
} from "../utils/dateUtils.js";
import { escapeRegex } from "../utils/escapeRegex.js";
import { phoneDigits, readMemberSession, readPhoneProof } from "../utils/memberSession.js";
import {
  existingMembershipMessage,
  findExistingMembership,
  isMembershipCurrent,
  recordRenewalVerification,
  renewalNotOpenMessage,
  renewalStart,
} from "../services/membershipRules.js";
import {
  MEMBERSHIP_ANNUAL_FEES,
  expectedMembershipFee,
  parseMembershipYears,
  type MembershipTier,
} from "../config/membership.js";

const findMemberByNo = (memberNo: string) =>
  Member.findOne({ memberNo: { $regex: new RegExp(`^${escapeRegex(String(memberNo).trim())}$`, "i") } });

/** True when a Mongo insert failed because this Razorpay payment is already recorded. */
const isDuplicatePaymentError = (e: any) =>
  e?.code === 11000 && Boolean(e?.keyPattern?.razorpayPaymentId || String(e?.message || "").includes("razorpayPaymentId"));

/** Adds a donation to its patient's raised total exactly once, however many times the payment is processed. */
async function creditPatientOnce(donation: { _id: any; patientSlug?: string; amount: number }) {
  if (!donation.patientSlug) return;
  const first = await Donation.updateOne(
    { _id: donation._id, patientCreditedAt: { $exists: false } },
    { $set: { patientCreditedAt: new Date() } }
  );
  if (first.modifiedCount === 1) {
    await Patient.findOneAndUpdate(
      { slug: donation.patientSlug },
      { $inc: { raisedAmount: Number(donation.amount), donorsCount: 1 } }
    );
  }
}

/** Posts the ledger credit for a payment once; skips the counter when the entry already exists. */
async function postPaymentLedgerOnce(paymentId: string, entry: Record<string, any>) {
  const idempotencyKey = `rzp_pay_${paymentId}`;
  if (await LedgerEntry.exists({ idempotencyKey })) return;
  const now = new Date();
  const ledgerEntryNo = await getNextTransactionNo();
  try {
    await LedgerEntry.findOneAndUpdate(
      { idempotencyKey },
      {
        $setOnInsert: {
          entryNo: ledgerEntryNo,
          effectiveDate: now,
          postedAt: now,
          fy: getCurrentFinancialYear(),
          month: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`,
          direction: "credit",
          type: "donation",
          paymentMethod: "Razorpay / Online",
          idempotencyKey,
          ...entry,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  } catch (e: any) {
    // A concurrent call posted the same entry first.
    if (e?.code !== 11000) throw e;
  }
}

/**
 * Lets only one request at a time apply a membership payment. A slow site makes people click again or
 * refresh, and two parallel verifies would otherwise create two members or extend validity twice.
 */
async function claimMembershipPayment(paymentId: string): Promise<boolean> {
  try {
    await PaymentEvent.create({
      provider: "razorpay",
      eventId: `member_verify_${paymentId}`,
      eventType: "membership.verify",
      payload: { paymentId },
      status: "received",
      receivedAt: new Date(),
    });
    return true;
  } catch (e: any) {
    if (e?.code !== 11000) throw e;
    // A lock left behind by a request that was cut off (serverless timeout) is taken over after a minute.
    const stale = await PaymentEvent.findOneAndUpdate(
      {
        eventId: `member_verify_${paymentId}`,
        status: "received",
        receivedAt: { $lt: new Date(Date.now() - 60_000) },
      },
      { $set: { receivedAt: new Date() } }
    );
    return Boolean(stale);
  }
}

const releaseMembershipClaim = (paymentId: string) =>
  PaymentEvent.deleteOne({ eventId: `member_verify_${paymentId}`, status: "received" }).catch(() => undefined);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function createOrderController(req: Request, res: Response): Promise<void> {
  try {
    const { amount, receipt, notes } = req.body;

    if (!amount) {
      res.status(400).json({
        success: false,
        message: "Amount is required (in Rupees or minimum 1)",
      });
      return;
    }

    // Membership orders must be for exactly the plan price (tier fee × years), so nobody is ever
    // charged a wrong amount and nobody can buy a card for less than its price.
    const isMembershipOrder = notes?.isMembership === "true" || notes?.isRenewal === "true";
    if (isMembershipOrder) {
      const tier = notes.category ?? notes.tier;
      const expected = expectedMembershipFee(tier, notes.years);
      if (expected === null) {
        res.status(400).json({ success: false, message: "Invalid membership plan or period selected." });
        return;
      }
      if (Math.abs(Number(amount) - expected) > 0.01) {
        res.status(400).json({
          success: false,
          message: `The amount does not match the selected plan (₹${expected.toLocaleString("en-IN")}). Please refresh and try again.`,
        });
        return;
      }
      if (notes.isRenewal === "true") {
        const existing = notes.memberNo ? await findMemberByNo(String(notes.memberNo)) : null;
        if (!existing) {
          res.status(404).json({ success: false, message: "Membership ID not found. Please check it before paying." });
          return;
        }
        // No mid-term renewal or plan change: the running period is already paid for at its plan's price.
        if (isMembershipCurrent(existing)) {
          res.status(409).json({ success: false, code: "RENEWAL_NOT_OPEN", message: renewalNotOpenMessage(existing) });
          return;
        }
      } else {
        if (!notes.email && !notes.phone) {
          res.status(400).json({ success: false, message: "Email or mobile number is required for membership." });
          return;
        }
        // One membership per person: an existing member renews instead of applying again.
        const existing = await findExistingMembership(notes.email, notes.phone);
        if (existing) {
          res.status(409).json({ success: false, code: "MEMBERSHIP_EXISTS", message: existingMembershipMessage(existing) });
          return;
        }
      }
    }

    const order = await createRazorpayOrder({
      amountRupees: Number(amount),
      receipt,
      notes,
    });

    res.status(200).json({
      success: true,
      order_id: order.order_id,
      amount: order.amount,
      currency: order.currency,
      key_id: RAZORPAY_CONFIG.key_id,
    });
  } catch (error: any) {
    console.error("createOrderController error:", error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({
      success: false,
      message: error.message || "Failed to create Razorpay order",
    });
  }
}

export async function verifyPaymentController(req: Request, res: Response): Promise<void> {
  // Set while this request holds the membership lock for its payment, so a failure releases it for a retry.
  let heldMemberClaim: string | null = null;
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      donationData,
      memberData,
    } = req.body;

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      res.status(400).json({
        success: false,
        message: "Missing razorpay_order_id, razorpay_payment_id, or razorpay_signature",
      });
      return;
    }

    const isValid = verifyRazorpaySignature({
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      signature: razorpay_signature,
    });

    if (!isValid) {
      res.status(400).json({
        success: false,
        message: "Payment signature verification failed. Untrusted payment.",
      });
      return;
    }

    // The amount arrives from the browser, so check it against the order ISLAH created on the server.
    const claimed = donationData || memberData;
    let orderRupees = 0;
    if (claimed) {
      const order: any = await razorpayInstance.orders.fetch(razorpay_order_id);
      orderRupees = Number(order?.amount) / 100;
      if (claimed.amount === undefined || claimed.amount === null || claimed.amount === "") {
        claimed.amount = orderRupees;
      } else if (!Number.isFinite(Number(claimed.amount)) || Math.abs(Number(claimed.amount) - orderRupees) > 0.01) {
        res.status(400).json({
          success: false,
          message: "Payment amount does not match the order. Please contact ISLAH with your payment ID.",
        });
        return;
      }
    }

    let createdReceiptNo: string | undefined;
    let createdDonationRef: string | undefined;
    let savedEntity: any = null;

    // Handle Donation persistence upon verified payment
    if (donationData) {
      // Razorpay's webhook may already have recorded this payment, or the browser may be retrying
      // (slow network, double click, refresh): complete that record instead of creating a second one.
      // Structured answers from the Donation & Community Support Form (recognition, programme, etc.)
      const formMeta: Record<string, any> =
        donationData.metadata && typeof donationData.metadata === "object" && !Array.isArray(donationData.metadata)
          ? donationData.metadata
          : {};
      const isPublicConsent = donationData.websiteConsent === "Yes" || Boolean(donationData.isPublicConsent);
      let existingDonation: any = null;
      let donation: any = null;
      let createdCertificateNo = "";

      // A second attempt only runs when a parallel request inserted this payment between our read and write.
      for (let attempt = 0; attempt < 2 && !savedEntity; attempt++) {
        existingDonation = await Donation.findOne({
          $or: [{ razorpayPaymentId: razorpay_payment_id }, { transactionId: razorpay_payment_id }],
        });
        createdReceiptNo = existingDonation?.receiptNo || (await getNextReceiptNumber());
        createdDonationRef =
          existingDonation?.donationNo && existingDonation.donationNo.startsWith("ISLAH-DON")
            ? existingDonation.donationNo
            : await getNextDonationReference();
        createdCertificateNo =
          existingDonation?.certificateNo || createdReceiptNo!.replace(/RCPT|REC/i, "CERT");

        const donationFields = {
          receiptNo: createdReceiptNo,
          certificateNo: createdCertificateNo,
          donationNo: createdDonationRef,
          donorName: (donationData.donorName || "Anonymous Donor").trim(),
          donorType: donationData.donorType || "Individual",
          email: (donationData.email || "").trim().toLowerCase(),
          phone: (donationData.phone || "").trim(),
          countryCode: donationData.countryCode || "+91",
          address: donationData.address || (donationData.city ? `${donationData.city}, ${donationData.state || ""}`.trim() : "Online Supporter"),
          city: donationData.city || "Not Specified",
          state: donationData.state || "Not Specified",
          pincode: donationData.pincode || "000000",
          financialType: donationData.financialType || "General Donation",
          frequency: donationData.frequency || "One Time",
          amount: Number(donationData.amount),
          taxExemption: Boolean(donationData.taxExemption),
          pan: donationData.pan ? donationData.pan.toUpperCase() : undefined,
          panFileUrl: donationData.panFileUrl,
          donorPhotoUrl: donationData.donorPhotoUrl,
          patientSlug: donationData.patientSlug,
          paymentMode: "Online",
          paymentStatus: "Success",
          transactionId: razorpay_payment_id,
          razorpayOrderId: razorpay_order_id,
          razorpayPaymentId: razorpay_payment_id,
          razorpaySignature: razorpay_signature,
          websiteConsent: donationData.websiteConsent,
          isPublicConsent,
          recurringPledge: donationData.recurringPledge,
          pledgeMonths: donationData.pledgeMonths,
          reminder: donationData.reminder || "None",
          workAreaId: donationData.workAreaId,
          notes: `Razorpay Order: ${razorpay_order_id}`,
          metadata: formMeta,
        };
        donation = existingDonation ?? new Donation(donationFields);
        if (existingDonation) existingDonation.set(donationFields);

        try {
          savedEntity = await donation.save();
        } catch (e: any) {
          if (attempt === 0 && !existingDonation && isDuplicatePaymentError(e)) continue;
          throw e;
        }
      }
      const firstFormSubmission = !existingDonation || !existingDonation.metadata?.source;
      createdReceiptNo = createdReceiptNo!;

      // If tied to a patient, credit the raised funds once (the webhook may have done it already).
      await creditPatientOnce(savedEntity);

      // Add Receipt to Document Verification Centre
      await Verification.findOneAndUpdate(
        { documentNo: createdReceiptNo },
        {
          documentNo: createdReceiptNo,
          documentType: "donation_receipt",
          title: `${donationData.taxExemption ? "Donation Receipt (Tax Documentation Requested)" : "Donation Receipt"} - ${donationData.financialType || "General"}`,
          issuedTo: donationData.donorName,
          issueDate: new Date(),
          status: "Verified",
          details: {
            receiptNo: createdReceiptNo,
            certificateNo: createdCertificateNo,
            amount: Number(donationData.amount),
            pan: donationData.pan,
            transactionId: razorpay_payment_id,
            orderId: razorpay_order_id,
          },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );

      // Add Certificate to Document Verification Centre
      await Verification.findOneAndUpdate(
        { documentNo: createdCertificateNo },
        {
          documentNo: createdCertificateNo,
          documentType: "programme_certificate",
          title: `Donor Appreciation Certificate - ${donationData.financialType || "General"}`,
          issuedTo: donationData.donorName,
          issueDate: new Date(),
          status: "Verified",
          details: {
            receiptNo: createdReceiptNo,
            certificateNo: createdCertificateNo,
            amount: Number(donationData.amount),
            transactionId: razorpay_payment_id,
          },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );

      // Automatically post to append-only LedgerEntry (once per payment)
      try {
        await postPaymentLedgerOnce(razorpay_payment_id, {
          amountPaise: Math.round(Number(donationData.amount) * 100),
          head: donationData.financialType || "General Donation",
          sourceType: "donation",
          sourceId: savedEntity._id,
          workAreaId: donationData.workAreaId || "HLT",
          fundType: donationData.fundType || "general",
          createdBy: "payment_verification",
        });
      } catch (ledgerErr) {
        console.warn("Ledger entry recording warning:", ledgerErr);
      }

      // Synchronize with Community Directory Spotlight
      syncToCommunityDirectory({
        id: `dir-donor-${createdReceiptNo}`,
        name: (typeof formMeta.displayName === "string" && formMeta.displayName.trim()) || donationData.donorName,
        role: `${donationData.financialType || "General"} Supporter`,
        type: "donor",
        location: [donationData.city, donationData.state].filter(Boolean).join(", ") || "India",
        avatar: donationData.donorPhotoUrl || "",
        category: donationData.financialType || "Recognised Supporter",
        bio: `Supported ISLAH ${donationData.financialType || "community"} initiative.`,
        isPublicConsent,
        receiptNo: createdReceiptNo,
        certificateNo: createdCertificateNo,
        email: donationData.email,
        phone: donationData.phone,
      }).catch((e) => console.warn("Donor directory sync warning:", e));

      // Dispatch 80G Donation Receipt email with PDF Attachment
      // Retries reach this point too, so claim the "email sent" flag atomically before sending.
      const emailClaim =
        donation.email && firstFormSubmission
          ? await Donation.updateOne(
              { _id: savedEntity._id, receiptEmailSentAt: { $exists: false } },
              { $set: { receiptEmailSentAt: new Date() } }
            )
          : null;
      if (emailClaim?.modifiedCount === 1) {
        sendReceiptEmail(donation.email, {
          donorName: donation.donorName,
          donorType: donation.donorType,
          email: donation.email,
          phone: donation.phone,
          address: donation.address,
          city: donation.city,
          state: donation.state,
          pincode: donation.pincode,
          receiptNo: createdReceiptNo,
          amount: donation.amount,
          cause: donation.financialType,
          paymentMode: donation.paymentMode,
          pan: donation.pan,
          taxExemption: donation.taxExemption,
          transactionId: donation.transactionId,
          createdAt: donation.createdAt,
          donationRef: createdDonationRef,
          certificateNo: createdCertificateNo,
          frequency: donation.frequency,
          purpose: typeof formMeta.purpose === "string" ? formMeta.purpose : undefined,
        }).catch((e) => console.warn("Donation receipt email failed:", e));
      }
    }

    // Handle Member registration or renewal upon verified payment
    if (memberData) {
      // The plan must be a real tier/period and the paid order must equal its price.
      const planYears = parseMembershipYears(memberData.membershipPeriod);
      const planFee = expectedMembershipFee(memberData.category, memberData.membershipPeriod);
      if (planFee === null || planYears === null) {
        res.status(400).json({
          success: false,
          message: `Invalid membership plan. Your payment (${razorpay_payment_id}) is safe — please contact ISLAH to complete your membership.`,
        });
        return;
      }
      if (Math.abs(orderRupees - planFee) > 0.01) {
        res.status(400).json({
          success: false,
          message: `Payment amount does not match the membership plan. Please contact ISLAH with your payment ID (${razorpay_payment_id}).`,
        });
        return;
      }
      const tier = memberData.category as MembershipTier;

      // A retry (network drop, double click, refresh) must not create a second membership
      // or extend the same membership twice for one payment.
      const alreadyApplied = await Member.findOne({ transactionId: razorpay_payment_id });
      if (alreadyApplied) {
        res.status(200).json({
          success: true,
          message: "Payment already verified",
          payment_id: razorpay_payment_id,
          order_id: razorpay_order_id,
          receiptNo: alreadyApplied.receiptNo,
          entity: alreadyApplied,
        });
        return;
      }

      if (!(await claimMembershipPayment(razorpay_payment_id))) {
        // Another request (a double click or refresh) is applying this payment right now: wait for it.
        for (let i = 0; i < 8; i++) {
          await sleep(1000);
          const applied = await Member.findOne({ transactionId: razorpay_payment_id });
          if (applied) {
            res.status(200).json({
              success: true,
              message: "Payment already verified",
              payment_id: razorpay_payment_id,
              order_id: razorpay_order_id,
              receiptNo: applied.receiptNo,
              entity: applied,
            });
            return;
          }
        }
        res.status(409).json({
          success: false,
          message: `Your payment (${razorpay_payment_id}) is still being processed. Please wait a minute, then check your membership status.`,
        });
        return;
      }
      heldMemberClaim = razorpay_payment_id;

      const catKey = tier as MemberCategory;
      const CATEGORY_CODE_MAP: Record<string, string> = {
        Blue: "BL",
        Yellow: "YL",
        Green: "GR",
        Orange: "OR",
        Community: "COM",
        Contributing: "CON",
        Patron: "PAT",
      };
      const catCode = CATEGORY_CODE_MAP[catKey] || catKey.slice(0, 2).toUpperCase();
      const periodMultiplier = planYears;

      createdReceiptNo = await getNextReceiptNumber();

      if (memberData.isRenewal && memberData.memberNo) {
        // ── RENEWAL FLOW VIA RAZORPAY ──
        const existing = await findMemberByNo(memberData.memberNo);

        if (!existing) {
          await releaseMembershipClaim(razorpay_payment_id);
          heldMemberClaim = null;
          res.status(404).json({
            success: false,
            message: `Membership ID not found. Your payment (${razorpay_payment_id}) is safe — please contact ISLAH to apply it.`,
          });
          return;
        }

        {
          const newValidTill = calculateMembershipRenewalExpiry(existing.validTill, periodMultiplier);
          existing.lastPayment = {
            type: "Renewal",
            paidAt: new Date(),
            from: renewalStart(existing.validTill),
            years: periodMultiplier,
            amount: planFee,
          };
          existing.membershipPeriod = periodMultiplier;

          // "Change plan & renew" pays the new tier's price, so the card moves to that tier.
          existing.category = catKey;
          existing.annualFee = MEMBERSHIP_ANNUAL_FEES[tier];
          // Contact details confirmed in the renewal form. Anyone may pay a renewal for a membership ID,
          // but only the member signed in by OTP may change its details, and a new mobile needs its own OTP.
          const session = readMemberSession(req);
          const isOwner = session?.memberId === existing._id.toString();
          if (isOwner) {
            if (typeof memberData.name === "string" && memberData.name.trim().length >= 2) existing.name = memberData.name.trim();
            if (typeof memberData.email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(memberData.email.trim()))
              existing.email = memberData.email.trim().toLowerCase();
            const newPhone = phoneDigits(typeof memberData.phone === "string" ? memberData.phone : "");
            if (newPhone.length === 10 && newPhone !== phoneDigits(existing.phone)) {
              const proof = readPhoneProof(memberData.phoneProof);
              if (proof && proof.memberId === existing._id.toString() && proof.phone === newPhone) existing.phone = newPhone;
            }
          }

          existing.validTill = newValidTill;
          existing.status = "Active";
          existing.receiptNo = createdReceiptNo;
          existing.paymentMode = "Razorpay / Online";
          existing.transactionId = razorpay_payment_id;
          await existing.save();
          savedEntity = existing;

          // Update Verification Record
          await recordRenewalVerification(existing, createdReceiptNo, planFee);

          if (existing.email) {
            sendMembershipCardEmail(existing.email, {
              name: existing.name,
              memberNo: existing.memberNo,
              category: existing.category,
              validTill: newValidTill.toISOString().split("T")[0],
              annualFee: existing.annualFee,
              receiptNo: createdReceiptNo,
            }).catch((e) => console.warn("Renewal email notification failed:", e));
          }
        }
      } else {
        // ── NEW MEMBER REGISTRATION VIA RAZORPAY ──
        // create-order already refuses a second membership; this catches an order made with other
        // details than the form sends. The payment stays on record for ISLAH to refund or apply.
        const duplicate = await findExistingMembership(memberData.email, memberData.mobile || memberData.phone);
        if (duplicate) {
          await releaseMembershipClaim(razorpay_payment_id);
          heldMemberClaim = null;
          res.status(409).json({
            success: false,
            code: "MEMBERSHIP_EXISTS",
            message: `${existingMembershipMessage(duplicate)} Your payment (${razorpay_payment_id}) is safe — please contact ISLAH and it will be refunded or applied to your membership.`,
          });
          return;
        }
        const memberNo = await getNextMemberNumber(catCode);
        const memberCertNo = `CERT-${memberNo}`;
        const isPublicConsent =
          memberData.consentDisplay === "public" ||
          memberData.consentDisplay === "yes" ||
          Boolean(memberData.isPublicConsent);

        const validFrom = new Date();
        const validTill = calculateMembershipExpiry(validFrom, periodMultiplier);

        const member = new Member({
          memberNo,
          name: (memberData.fullName || memberData.name || "").trim(),
          fatherName: memberData.fatherName,
          category: catKey,
          // Per-year fee of the tier; the total paid is annualFee × membershipPeriod.
          annualFee: MEMBERSHIP_ANNUAL_FEES[tier],
          membershipPeriod: periodMultiplier,
          email: (memberData.email || "").trim(),
          phone: (memberData.mobile || memberData.phone || "").trim(),
          countryCode: memberData.countryCode || "+91",
          state: memberData.state || "Bihar",
          district: memberData.district || "Darbhanga",
          address: memberData.address,
          pincode: memberData.pincode,
          consentDisplay: memberData.consentDisplay || "public",
          isPublicConsent,
          status: "Active",
          validFrom,
          validTill,
          receiptNo: createdReceiptNo,
          certificateNo: memberCertNo,
          lastPayment: { type: "New Membership", paidAt: validFrom, from: validFrom, years: periodMultiplier, amount: planFee },
          photoUrl: memberData.photoUrl,
          metadata: memberData.metadata || {},
          paymentMode: "Razorpay / Online",
          transactionId: razorpay_payment_id,
        });

        savedEntity = await member.save();

        // Add Membership Certificate to Document Verification Centre
        await Verification.findOneAndUpdate(
          { documentNo: memberNo },
          {
            documentNo: memberNo,
            documentType: "membership_certificate",
            title: `Official Membership Certificate - ${catKey}`,
            issuedTo: member.name,
            issueDate: validFrom,
            validTill,
            status: "Verified",
            details: {
              memberNo,
              certificateNo: memberCertNo,
              category: catKey,
              district: member.district,
              state: member.state,
              transactionId: razorpay_payment_id,
              orderId: razorpay_order_id,
            },
          },
          { upsert: true, new: true, setDefaultsOnInsert: true }
        );

        // Also register secondary certificate token for verification lookup
        await Verification.findOneAndUpdate(
          { documentNo: memberCertNo },
          {
            documentNo: memberCertNo,
            documentType: "membership_certificate",
            title: `Official Membership Certificate - ${catKey}`,
            issuedTo: member.name,
            issueDate: validFrom,
            validTill,
            status: "Verified",
            details: {
              memberNo,
              certificateNo: memberCertNo,
              category: catKey,
              district: member.district,
              state: member.state,
            },
          },
          { upsert: true, new: true, setDefaultsOnInsert: true }
        );

        // Add Membership Receipt to Document Verification Centre
        await Verification.findOneAndUpdate(
          { documentNo: createdReceiptNo },
          {
            documentNo: createdReceiptNo,
            documentType: "donation_receipt",
            title: `Membership Fee Receipt - ${catKey}`,
            issuedTo: member.name,
            issueDate: validFrom,
            status: "Verified",
            details: {
              receiptNo: createdReceiptNo,
              memberNo,
              amount: planFee,
              transactionId: razorpay_payment_id,
            },
          },
          { upsert: true, new: true, setDefaultsOnInsert: true }
        );

        // Synchronize with Community Directory Spotlight
        const displayName =
          memberData.consentDisplay === "anonymous" ? "Anonymous Supporter" : member.name;
        syncToCommunityDirectory({
          id: `dir-mem-${memberNo}`,
          name: displayName,
          role: `${catKey} Member`,
          type: "member",
          location: [member.district, member.state].filter(Boolean).join(", ") || "Darbhanga, Bihar",
          avatar: member.photoUrl || "",
          category: `${catKey} Card`,
          bio: `ISLAH Community Member (${catKey} Tier)`,
          isPublicConsent,
          memberNo,
          receiptNo: createdReceiptNo,
          certificateNo: memberCertNo,
          email: member.email,
          phone: member.phone,
        }).catch((e) => console.warn("Member directory sync warning:", e));

        // Dispatch Membership card welcome email
        if (member.email) {
          sendMembershipCardEmail(member.email, {
            name: member.name,
            memberNo: member.memberNo,
            category: member.category,
            validTill: validTill.toISOString().split("T")[0],
            annualFee: member.annualFee,
            receiptNo: createdReceiptNo,
          }).catch((e) => console.warn("Member card email failed:", e));
        }
      }
    }

    if (heldMemberClaim) {
      await PaymentEvent.updateOne(
        { eventId: `member_verify_${heldMemberClaim}` },
        { status: "processed", processedAt: new Date() }
      );
      heldMemberClaim = null;
    }

    res.status(200).json({
      success: true,
      message: "Payment verified successfully",
      payment_id: razorpay_payment_id,
      order_id: razorpay_order_id,
      receiptNo: createdReceiptNo,
      donationRef: createdDonationRef,
      entity: savedEntity,
    });
  } catch (error: any) {
    if (heldMemberClaim) await releaseMembershipClaim(heldMemberClaim);
    console.error("verifyPaymentController error:", error);
    res.status(500).json({
      success: false,
      message: error.message || "Failed to process payment verification",
    });
  }
}

export async function handleWebhookController(req: Request, res: Response): Promise<void> {
  try {
    const signature = req.headers["x-razorpay-signature"] as string;
    if (!signature) {
      res.status(400).json({ success: false, message: "Missing x-razorpay-signature header" });
      return;
    }

    const rawBody = Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.from(typeof req.body === "string" ? req.body : JSON.stringify(req.body), "utf8");

    const isValid = verifyWebhookSignature({ body: rawBody, signature });
    if (!isValid) {
      res.status(400).json({ success: false, message: "Invalid webhook signature" });
      return;
    }

    const bodyJson = Buffer.isBuffer(req.body)
      ? JSON.parse(req.body.toString("utf8"))
      : req.body;

    const event = bodyJson.event;
    const payload = bodyJson.payload;
    const eventIdHeader = req.headers["x-razorpay-event-id"] as string;
    const eventId =
      eventIdHeader ||
      bodyJson.id ||
      (payload?.payment?.entity?.id ? `evt_${payload.payment.entity.id}` : undefined);

    // Idempotency check via PaymentEvent
    if (eventId) {
      const existingEvent = await PaymentEvent.findOne({ eventId });
      if (existingEvent && (existingEvent.status === "processed" || existingEvent.status === "ignored")) {
        res.status(200).json({ status: "ok", message: "Event already processed" });
        return;
      }
      if (!existingEvent) {
        try {
          await PaymentEvent.create({
            provider: "razorpay",
            eventId,
            eventType: event || "unknown",
            payload: bodyJson,
            status: "received",
            receivedAt: new Date(),
          });
        } catch (e: any) {
          // Razorpay delivered the same event twice at once; the donation insert below is still guarded.
          if (e?.code !== 11000) throw e;
        }
      }
    }

    // Idempotent processing of payment.captured
    if (event === "payment.captured") {
      const payment = payload?.payment?.entity;
      if (payment) {
        const paymentId = payment.id;
        let donation = await Donation.findOne({
          $or: [{ razorpayPaymentId: paymentId }, { transactionId: paymentId }],
        });
        const notes = payment.notes || {};
        // Membership fees are recorded by the membership flow, never as donations.
        const isMembershipPayment =
          notes.purpose === "membership" ||
          notes.isMembership === "true" ||
          notes.isRenewal === "true" ||
          Boolean(notes.memberNo) ||
          Boolean(notes.category && notes.years);
        if (!donation && !isMembershipPayment) {
          const receiptNo = await getNextReceiptNo();
          const amountInPaise = Number(payment.amount);
          const amountInRupees = amountInPaise / 100;
          const feeInPaise = Number(payment.fee || 0);
          const taxInPaise = Number(payment.tax || 0);
          const netInPaise = amountInPaise - feeInPaise - taxInPaise;

          donation = new Donation({
            receiptNo,
            donationNo: receiptNo,
            donorName: notes.donorName || "Supporter",
            donorType: notes.donorType || "Individual",
            email: payment.email || notes.email || "support@iwfindia.org",
            phone: payment.contact || notes.phone || "N/A",
            countryCode: notes.countryCode || "+91",
            address: notes.address || "Online Supporter",
            city: notes.city || "Not Specified",
            state: notes.state || "Not Specified",
            pincode: notes.pincode || "",
            financialType: notes.financialType || "General Donation",
            frequency: ["Monthly", "Yearly"].includes(notes.frequency) ? notes.frequency : "One Time",
            amount: amountInRupees,
            amountPaise: amountInPaise,
            grossPaise: amountInPaise,
            feePaise: feeInPaise,
            taxOnFeePaise: taxInPaise,
            netPaise: netInPaise,
            workAreaId: notes.workAreaId || "HLT",
            initiativeId: notes.initiativeId,
            source: "online",
            taxExemption: Boolean(notes.pan),
            pan: notes.pan ? String(notes.pan).toUpperCase() : undefined,
            paymentMode: "Online",
            paymentStatus: "Success",
            transactionId: paymentId,
            razorpayOrderId: payment.order_id,
            razorpayPaymentId: paymentId,
            patientSlug: notes.patientSlug,
            reminder: notes.reminder || "None",
            notes: `Webhook Captured. Order ID: ${payment.order_id}`,
          });

          try {
            await donation.save();
          } catch (e: any) {
            // The browser's verify call recorded this payment a moment earlier: nothing more to do.
            if (isDuplicatePaymentError(e)) donation = null;
            else throw e;
          }

          if (donation) {
            await creditPatientOnce(donation);

            await Verification.findOneAndUpdate(
              { documentNo: receiptNo },
              {
                $setOnInsert: {
                  documentNo: receiptNo,
                  documentType: "donation_receipt",
                  title: `80G Donation Receipt - ${notes.financialType || "General"}`,
                  issuedTo: notes.donorName || "Supporter",
                  issueDate: new Date(),
                  status: "Verified",
                  details: {
                    receiptNo,
                    amount: amountInRupees,
                    transactionId: paymentId,
                    orderId: payment.order_id,
                  },
                },
              },
              { upsert: true, new: true, setDefaultsOnInsert: true }
            );

            // Post to immutable LedgerEntry (shares the verify path's idempotency key)
            try {
              await postPaymentLedgerOnce(paymentId, {
                amountPaise: amountInPaise,
                head: notes.financialType || "General Donation",
                sourceType: "donation",
                sourceId: donation._id,
                workAreaId: notes.workAreaId || "HLT",
                fundType: notes.fundType || "general",
                createdBy: "razorpay_webhook",
              });
            } catch (ledgerErr) {
              console.warn("Ledger entry recording warning from webhook:", ledgerErr);
            }
          }
        }

        // The browser's verify call usually records the donation first, and it does not know
        // Razorpay's fee. Fill the fee in from the webhook so gross, fee and net stay apart.
        const webhookFeePaise = Number(payment.fee || 0);
        if (!isMembershipPayment && webhookFeePaise > 0) {
          const webhookTaxPaise = Number(payment.tax || 0);
          const grossPaise = Number(payment.amount);
          await Donation.updateOne(
            {
              $and: [
                { $or: [{ razorpayPaymentId: paymentId }, { transactionId: paymentId }] },
                { $or: [{ feePaise: { $exists: false } }, { feePaise: 0 }] },
              ],
            },
            {
              $set: {
                grossPaise,
                feePaise: webhookFeePaise,
                taxOnFeePaise: webhookTaxPaise,
                netPaise: grossPaise - webhookFeePaise - webhookTaxPaise,
              },
            }
          );
        }
      }
    }

    if (eventId) {
      await PaymentEvent.findOneAndUpdate(
        { eventId },
        { status: "processed", processedAt: new Date() }
      );
    }

    res.status(200).json({ status: "ok" });
  } catch (error: any) {
    console.error("handleWebhookController error:", error);
    res.status(500).json({ success: false, message: "Webhook processing error" });
  }
}
