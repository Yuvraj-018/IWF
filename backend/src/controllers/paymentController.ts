import { Request, Response } from "express";
import {
  createRazorpayOrder,
  verifyRazorpaySignature,
  verifyWebhookSignature,
  paymentSetup,
} from "../services/razorpayService.js";
import { RAZORPAY_CONFIG, razorpayInstance } from "../config/razorpay.js";
import { Donation, type IDonation } from "../models/Donation.js";
import { Patient } from "../models/Patient.js";
import { Verification } from "../models/Verification.js";
import { PaymentEvent } from "../models/PaymentEvent.js";
import { LedgerEntry } from "../models/LedgerEntry.js";
import { isEmailConfigured, sendAdminInboundNotificationEmail, sendReceiptEmail } from "../services/emailService.js";
import { accountNameFor } from "../services/accountService.js";
import { invalidateCache } from "../middlewares/cache.js";
import {
  getNextReceiptNumber,
  getNextDonationReference,
  getNextReceiptNo,
  getNextTransactionNo,
  getCurrentFinancialYear,
} from "../utils/idGenerator.js";
import { keepAlive } from "../utils/keepAlive.js";
import {
  existingMembershipMessage,
  findExistingMembership,
  isMembershipCurrent,
  renewalNotOpenMessage,
} from "../services/membershipRules.js";
import {
  applyMembershipPayment,
  applyPaidOrder,
  findMemberByNo,
  finishPaidMembership,
  isMembershipOrder,
  keepMembershipForm,
  membershipPlanOf,
  tellStaffAboutPayment,
} from "../services/membershipPayment.js";
import { expectedMembershipFee } from "../config/membership.js";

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
    invalidateCache("patients");
  }
}

/** Emails staff about an online donation once, whether the browser or Razorpay's webhook reports it first. */
async function alertStaffOnce(donation: IDonation): Promise<void> {
  if (!isEmailConfigured()) return;
  const first = await Donation.updateOne(
    { _id: donation._id, staffAlertedAt: { $exists: false } },
    { $set: { staffAlertedAt: new Date() } }
  );
  if (first.modifiedCount !== 1) return;
  const amount = `₹${Number(donation.amount).toLocaleString("en-IN")}`;
  const sent = await sendAdminInboundNotificationEmail(`New Donation: ${amount} from ${donation.donorName}`, {
    department: "donation",
    category: "Donation",
    title: `Donation Received - Receipt #${donation.receiptNo}`,
    items: [
      { label: "Donor Name", value: donation.donorName },
      { label: "Amount", value: amount },
      { label: "Cause / Purpose", value: donation.financialType },
      { label: "Payment Mode", value: donation.paymentMode },
      { label: "Receipt No", value: donation.receiptNo },
      { label: "Payment ID", value: donation.razorpayPaymentId || "" },
    ],
  });
  if (!sent) await Donation.updateOne({ _id: donation._id }, { $unset: { staffAlertedAt: 1 } });
}

/** Posts the ledger credit for a payment once; skips the counter when the entry already exists. */
async function postPaymentLedgerOnce(paymentId: string, entry: Record<string, any>) {
  const idempotencyKey = `rzp_pay_${paymentId}`;
  if (await LedgerEntry.exists({ idempotencyKey })) return;
  const now = new Date();
  const ledgerEntryNo = await getNextTransactionNo();
  try {
    // Created, not upserted: the ledger refuses updates to its money fields, upserts included.
    await LedgerEntry.create({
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
    });
  } catch (e: any) {
    // A concurrent call posted the same entry first.
    if (e?.code !== 11000) throw e;
  }
}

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
    const forMembership = isMembershipOrder(notes);
    if (forMembership) {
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
      // Paid before, but the browser closed too early: finish that one instead of taking money again.
      const finished = await finishPaidMembership({ phone: notes.phone, email: notes.email, memberNo: notes.memberNo });
      if (finished) {
        res.status(409).json({
          success: false,
          code: "MEMBERSHIP_EXISTS",
          message: `Your earlier payment (${finished.paymentId}) was received and membership ${finished.member.memberNo} is active now. You do not need to pay again. Sign in to see your card.`,
        });
        return;
      }
      if (String(notes.isRenewal) === "true") {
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
    if (forMembership) {
      // Needed only if the browser is closed right after paying, so it must not stop the payment.
      await keepMembershipForm(order.order_id, notes, req.body.memberData).catch((e) =>
        console.warn("Membership form could not be kept:", e?.message || e)
      );
    }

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

    // Purpose and amount arrive from the browser, so check them against the order ISLAH created on the server.
    const claimed = donationData || memberData;
    let order: any = null;
    let orderRupees = 0;
    if (claimed) {
      order = await razorpayInstance.orders.fetch(razorpay_order_id);
      orderRupees = Number(order?.amount) / 100;
      // One payment is one thing: a membership fee cannot also be booked as a donation, or the other way round.
      const paidForMembership = isMembershipOrder(order?.notes);
      if ((donationData && memberData) || paidForMembership !== Boolean(memberData)) {
        res.status(400).json({
          success: false,
          message: `This payment (${razorpay_payment_id}) was made for a ${paidForMembership ? "membership" : "donation"} and cannot be used for anything else. Please contact ISLAH if this looks wrong.`,
        });
        return;
      }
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
    let accountName: string | undefined;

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
      // One name per person: a known mobile number or email keeps its account's name, whatever was typed.
      // The receipt for a tax deduction carries the legal name on the PAN instead.
      if (donationData.donorType !== "Corporate") {
        accountName = await accountNameFor(donationData, formMeta.fullName || donationData.donorName, razorpay_payment_id);
        formMeta.fullName = accountName;
        delete formMeta.displayName;
        const legalName = donationData.taxExemption && typeof formMeta.legalName === "string" ? formMeta.legalName.trim() : "";
        donationData.donorName = legalName || accountName;
      }
      let existingDonation: any = null;
      let donation: any = null;
      let createdCertificateNo = "";
      // True once this payment's form was saved (or the money was returned): sending the same payment
      // again must not change the name, PAN or status on a receipt that is already issued.
      let settled = false;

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
          metadata: { ...formMeta, source: formMeta.source || "website" },
        };
        settled = Boolean(
          existingDonation && (existingDonation.metadata?.source || existingDonation.paymentStatus !== "Success")
        );
        donation = existingDonation ?? new Donation(donationFields);
        if (existingDonation && !settled) existingDonation.set(donationFields);

        try {
          savedEntity = await donation.save();
        } catch (e: any) {
          if (attempt === 0 && !existingDonation && isDuplicatePaymentError(e)) continue;
          throw e;
        }
      }
      createdReceiptNo = createdReceiptNo!;
      // From here on the saved record counts, not what the browser sent.
      const cause = savedEntity.financialType || "General";
      const record = (doc: Record<string, unknown>) => (settled ? { $setOnInsert: doc } : doc);

      // If tied to a patient, credit the raised funds once (the webhook may have done it already).
      await creditPatientOnce(savedEntity);

      // Receipt and certificate can be checked on the website.
      const issued = { issuedTo: savedEntity.donorName, issueDate: savedEntity.createdAt || new Date(), status: "Verified" };
      const details = {
        receiptNo: createdReceiptNo,
        certificateNo: createdCertificateNo,
        amount: savedEntity.amount,
        transactionId: razorpay_payment_id,
      };
      await Verification.findOneAndUpdate(
        { documentNo: createdReceiptNo },
        record({
          ...issued,
          documentNo: createdReceiptNo,
          documentType: "donation_receipt",
          title: `${savedEntity.taxExemption ? "Donation Receipt (Tax Documentation Requested)" : "Donation Receipt"} - ${cause}`,
          details: { ...details, pan: savedEntity.pan, orderId: razorpay_order_id },
        }),
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
      await Verification.findOneAndUpdate(
        { documentNo: createdCertificateNo },
        record({
          ...issued,
          documentNo: createdCertificateNo,
          documentType: "programme_certificate",
          title: `Donor Appreciation Certificate - ${cause}`,
          details,
        }),
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );

      // Automatically post to append-only LedgerEntry (once per payment)
      try {
        await postPaymentLedgerOnce(razorpay_payment_id, {
          amountPaise: Math.round(savedEntity.amount * 100),
          head: savedEntity.financialType || "General Donation",
          sourceType: "donation",
          sourceId: savedEntity._id,
          workAreaId: savedEntity.workAreaId || "HLT",
          fundType: donationData.fundType || "general",
          createdBy: "payment_verification",
        });
      } catch (ledgerErr) {
        console.warn("Ledger entry recording warning:", ledgerErr);
      }

      invalidateCache("community");
      keepAlive(alertStaffOnce(savedEntity)).catch((e) => console.warn("Donation alert failed:", e));

      // Dispatch 80G Donation Receipt email with PDF Attachment
      // Retries reach this point too, so claim the "email sent" flag atomically before sending.
      const emailClaim =
        donation.email && !settled
          ? await Donation.updateOne(
              { _id: savedEntity._id, receiptEmailSentAt: { $exists: false } },
              { $set: { receiptEmailSentAt: new Date() } }
            )
          : null;
      if (emailClaim?.modifiedCount === 1) {
        const sending = sendReceiptEmail(donation.email, {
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
        })
          .catch((e) => {
            console.warn("Donation receipt email failed:", e);
            return false;
          })
          // Not sent after all: the CMS must not list it as sent.
          .then(async (sent) => {
            if (!sent) await Donation.updateOne({ _id: savedEntity._id }, { $unset: { receiptEmailSentAt: 1 } });
          });
        keepAlive(sending).catch((e) => console.warn("Receipt email status not saved:", e));
      }
    }

    // Handle Member registration or renewal upon verified payment
    if (memberData) {
      const plan = membershipPlanOf(order.notes);
      const payment = { memberData, paymentId: razorpay_payment_id, orderId: razorpay_order_id, paidRupees: orderRupees, req };
      let outcome: Awaited<ReturnType<typeof applyMembershipPayment>> = plan
        ? await applyMembershipPayment({ ...payment, plan })
        : {
            ok: false,
            status: 400,
            message: `Invalid membership plan. Your payment (${razorpay_payment_id}) is safe. Please contact ISLAH to complete your membership.`,
          };
      // Another request (a double click, a refresh or Razorpay's webhook) is applying this payment: wait for it.
      for (let i = 0; plan && i < 8 && !outcome.ok && outcome.code === "STILL_PROCESSING"; i++) {
        await sleep(1000);
        outcome = await applyMembershipPayment({ ...payment, plan });
      }
      if (!outcome.ok) {
        const { status, code, message } = outcome;
        if (code !== "STILL_PROCESSING") {
          await tellStaffAboutPayment(razorpay_payment_id, message, { ...memberData, memberNo: plan?.memberNo });
        }
        res.status(status).json({ success: false, code, message });
        return;
      }
      savedEntity = outcome.member;
      createdReceiptNo = outcome.member.receiptNo;
    }

    res.status(200).json({
      success: true,
      message: "Payment verified successfully",
      ...(accountName ? { accountName } : {}),
      payment_id: razorpay_payment_id,
      order_id: razorpay_order_id,
      receiptNo: createdReceiptNo,
      donationRef: createdDonationRef,
      entity: savedEntity,
    });
  } catch (error: any) {
    // The payer sees a plain sentence; the technical reason stays in the server log.
    console.error("verifyPaymentController error:", error?.error?.description || error);
    const paymentId = typeof req.body?.razorpay_payment_id === "string" ? ` (${req.body.razorpay_payment_id})` : "";
    res.status(500).json({
      success: false,
      message: `Your payment${paymentId} was received but we could not finish recording it. Please do not pay again. Contact ISLAH with this payment ID.`,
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
        // The order ISLAH created says what the money is for; the payment's own notes come from the browser.
        // If Razorpay cannot be asked now, the error makes it deliver this event again later.
        const order: any = payment.order_id ? await razorpayInstance.orders.fetch(payment.order_id) : null;
        const notes = { ...(payment.notes || {}), ...(order?.notes || {}) };
        // Membership fees are recorded by the membership flow, never as donations.
        const isMembershipPayment = order
          ? isMembershipOrder(order.notes)
          : isMembershipOrder(notes) ||
            notes.purpose === "membership" ||
            Boolean(notes.memberNo) ||
            Boolean(notes.category && notes.years);
        if (isMembershipPayment && order) {
          // Usually the browser has done this already; if it was closed after paying, it happens here.
          const outcome = await applyPaidOrder(order, payment);
          if (!outcome.ok && outcome.code === "STILL_PROCESSING") throw new Error(outcome.message);
        } else if (isMembershipPayment) {
          await tellStaffAboutPayment(paymentId, "It was not paid through the website's membership form.", {
            ...notes,
            email: notes.email || payment.email,
            phone: notes.phone || payment.contact,
          });
        }
        if (!donation && !isMembershipPayment) {
          const receiptNo = await getNextReceiptNo();
          const amountInPaise = Number(payment.amount);
          const amountInRupees = amountInPaise / 100;
          const feeInPaise = Number(payment.fee || 0);
          const taxInPaise = Number(payment.tax || 0);
          // Razorpay's fee already includes the GST in `tax`, so only the fee comes off.
          const netInPaise = amountInPaise - feeInPaise;
          const donorName =
            notes.donorType === "Corporate"
              ? notes.donorName || "Supporter"
              : await accountNameFor(
                  { phone: notes.phone || payment.contact, email: notes.email || payment.email },
                  notes.donorName,
                  paymentId
                );

          donation = new Donation({
            receiptNo,
            donationNo: receiptNo,
            donorName,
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
            keepAlive(alertStaffOnce(donation)).catch((e) => console.warn("Donation alert failed:", e));

            await Verification.findOneAndUpdate(
              { documentNo: receiptNo },
              {
                $setOnInsert: {
                  documentNo: receiptNo,
                  documentType: "donation_receipt",
                  title: `80G Donation Receipt - ${notes.financialType || "General"}`,
                  issuedTo: donorName,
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
                netPaise: grossPaise - webhookFeePaise, // the fee already includes GST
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

/** GET /api/admin/payment-setup: test or live mode, the webhook address, and when Razorpay last reported a payment. */
export async function getPaymentSetup(req: Request, res: Response): Promise<void> {
  try {
    const protocol = String(req.headers["x-forwarded-proto"] || req.protocol).split(",")[0];
    const last = await PaymentEvent.findOne({ eventType: "payment.captured", eventId: { $not: /^member_verify_/ } })
      .sort({ _id: -1 })
      .select("receivedAt status")
      .lean();
    res.json({
      success: true,
      data: { ...paymentSetup(`${protocol}://${req.get("host")}`), lastWebhookAt: last?.receivedAt || null },
    });
  } catch (error) {
    console.error("getPaymentSetup error:", error);
    res.status(500).json({ success: false, message: "Could not load the payment setup" });
  }
}
