import { Request, Response } from "express";
import {
  createRazorpayOrder,
  verifyRazorpaySignature,
  verifyWebhookSignature,
  paymentSetup,
} from "../services/razorpayService.js";
import { RAZORPAY_CONFIG, razorpayInstance } from "../config/razorpay.js";
import { Donation } from "../models/Donation.js";
import { Patient } from "../models/Patient.js";
import { PaymentAttempt } from "../models/PaymentAttempt.js";
import { PaymentDispute } from "../models/PaymentDispute.js";
import { PaymentEvent } from "../models/PaymentEvent.js";
import { Settlement } from "../models/Settlement.js";
import { accountPhoto, accountRecords } from "../services/accountService.js";
import { logAudit } from "../services/auditService.js";
import { MIN_DONATION_RUPEES, keepPaymentAttempt, markAttemptPaid, recordDonationPayment } from "../services/donationPayment.js";
import {
  existingMembershipMessage,
  findExistingMembership,
  isMembershipCurrent,
  renewalNotOpenMessage,
} from "../services/membershipRules.js";
import {
  applyMembershipPayment,
  findMemberByNo,
  finishPaidMembership,
  isMembershipOrder,
  keepMembershipForm,
  membershipPlanOf,
  membersWithoutLedger,
  postMembershipFee,
  tellStaffAboutPayment,
} from "../services/membershipPayment.js";
import { WEBHOOK_EVENTS, applyRazorpayEvent, recordCapturedPayment } from "../services/razorpayEvents.js";
import { fetchSettlements } from "../services/settlementService.js";
import { expectedMembershipFee } from "../config/membership.js";
import { escapeRegex } from "../utils/escapeRegex.js";
import { istDayRange } from "../utils/dateUtils.js";
import { paginationMeta, readPagination } from "../utils/pagination.js";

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
    } else if (!(Number(amount) >= MIN_DONATION_RUPEES)) {
      res.status(400).json({ success: false, message: `The smallest donation is ₹${MIN_DONATION_RUPEES}.` });
      return;
    }

    // Money is collected only for a case that is still open.
    if (!forMembership && notes?.patientSlug) {
      const patient = await Patient.findOne({ slug: String(notes.patientSlug) }).select("status archivedAt").lean();
      if (!patient || patient.archivedAt || patient.status !== "Active") {
        res.status(409).json({
          success: false,
          code: "PATIENT_CLOSED",
          message: "This patient's appeal is closed. Please choose another patient or programme.",
        });
        return;
      }
    }

    const order = await createRazorpayOrder({
      amountRupees: Number(amount),
      receipt,
      notes,
    });
    // For staff, and to finish the donation if the browser is closed right after paying.
    await keepPaymentAttempt({
      orderId: order.order_id,
      kind: forMembership ? "membership" : "donation",
      amountPaise: order.amount,
      notes,
      form: forMembership ? undefined : req.body.donationData,
    }).catch((e) => console.warn("Payment attempt could not be kept:", e?.message || e));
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
      const recorded = await recordDonationPayment({
        paymentId: razorpay_payment_id,
        orderId: razorpay_order_id,
        paidRupees: orderRupees,
        browser: { form: donationData, signature: razorpay_signature },
      });
      savedEntity = recorded.donation;
      accountName = recorded.accountName;
      createdReceiptNo = recorded.donation.receiptNo;
      createdDonationRef = recorded.donation.donationNo;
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
      // The card may carry the photo already in My Account; only a signed-in owner gets to see it here.
      const { photoUrl } = outcome.member;
      if (photoUrl && photoUrl !== memberData.photoUrl) {
        const own = await accountRecords(req);
        if (!own || accountPhoto(own) !== photoUrl) {
          const { photoUrl: _photo, issued: _issued, ...rest } = outcome.member.toObject();
          savedEntity = rest;
        }
      }
      createdReceiptNo = outcome.member.receiptNo;
      await markAttemptPaid(razorpay_order_id, razorpay_payment_id);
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

    let used: boolean;
    try {
      used = await applyRazorpayEvent(String(event || ""), payload, bodyJson.created_at);
    } catch (e: any) {
      // Staff can see why; Razorpay gets an error and sends the event again later.
      if (eventId) await PaymentEvent.updateOne({ eventId }, { status: "failed", error: String(e?.error?.description || e?.message || e).slice(0, 500) });
      throw e;
    }
    if (eventId) {
      await PaymentEvent.updateOne(
        { eventId },
        { $set: { status: used ? "processed" : "ignored", processedAt: new Date() }, $unset: { error: 1 } }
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
      data: { ...paymentSetup(`${protocol}://${req.get("host")}`), events: WEBHOOK_EVENTS, lastWebhookAt: last?.receivedAt || null },
    });
  } catch (error) {
    console.error("getPaymentSetup error:", error);
    res.status(500).json({ success: false, message: "Could not load the payment setup" });
  }
}

const ABANDONED_MS = 60 * 60 * 1000;

/** GET /api/finance/online/attempts: every payment started on the website, also the failed and unfinished ones. */
export async function listPaymentAttempts(req: Request, res: Response): Promise<void> {
  try {
    const { status, kind, search } = req.query;
    const filter: Record<string, any> = {};
    const old = new Date(Date.now() - ABANDONED_MS);
    if (status === "left") Object.assign(filter, { status: "started", createdAt: { $lt: old } });
    else if (typeof status === "string" && status !== "all") filter.status = status;
    if (kind === "donation" || kind === "membership") filter.kind = kind;
    const days = istDayRange(req.query.from, req.query.to);
    if (days.from || days.to) {
      const between = { ...(days.from ? { $gte: days.from } : {}), ...(days.to ? { $lte: days.to } : {}) };
      filter.createdAt = { ...between, ...(status === "left" && !(days.to && days.to < old) ? { $lte: old } : {}) };
    }
    if (typeof search === "string" && search.trim()) {
      const like = new RegExp(escapeRegex(search.trim()), "i");
      filter.$or = ["name", "email", "phone", "orderId", "paymentId"].map((k) => ({ [k]: like }));
    }
    const page = readPagination(req) || { page: 1, limit: 20, skip: 0 };
    const week = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const [rows, total, counts] = await Promise.all([
      PaymentAttempt.find(filter).select("-form").sort({ createdAt: -1 }).skip(page.skip).limit(page.limit).lean(),
      PaymentAttempt.countDocuments(filter),
      PaymentAttempt.aggregate([
        { $match: { createdAt: { $gte: week } } },
        {
          $group: {
            _id: { $cond: [{ $and: [{ $eq: ["$status", "started"] }, { $lt: ["$createdAt", old] }] }, "left", "$status"] },
            count: { $sum: 1 },
            amountPaise: { $sum: "$amountPaise" },
          },
        },
      ]),
    ]);
    res.json({
      success: true,
      data: rows.map((r) => ({ ...r, status: r.status === "started" && r.createdAt < old ? "left" : r.status })),
      pagination: paginationMeta(page, total),
      week: Object.fromEntries(counts.map((c) => [c._id, { count: c.count, amountPaise: c.amountPaise }])),
    });
  } catch (error) {
    console.error("listPaymentAttempts error:", error);
    res.status(500).json({ success: false, message: "Could not load the payments" });
  }
}

/** POST /api/finance/online/attempts/:orderId/check: asks Razorpay, and records the money if it did arrive. */
export async function checkPaymentAttempt(req: Request, res: Response): Promise<void> {
  try {
    const attempt = await PaymentAttempt.findOne({ orderId: String(req.params.orderId) }).select("-form");
    if (!attempt) {
      res.status(404).json({ success: false, message: "Payment not found." });
      return;
    }
    let payments: any[];
    try {
      payments = ((await razorpayInstance.orders.fetchPayments(attempt.orderId)) as any)?.items || [];
    } catch (e: any) {
      console.error("checkPaymentAttempt:", e?.error?.description || e?.message || e);
      res.status(502).json({ success: false, message: "Razorpay could not be asked now. Please try again in a few minutes." });
      return;
    }
    const captured = payments.find((p) => p.status === "captured");
    if (captured) {
      await recordCapturedPayment(captured);
      const donation = await Donation.findOne({ razorpayPaymentId: captured.id }).select("receiptNo").lean();
      await logAudit({
        req,
        action: "finance.donation:recover",
        resourceType: "payment_attempt",
        resourceId: attempt.orderId,
        after: { paymentId: captured.id, receiptNo: donation?.receiptNo },
      });
      res.json({
        success: true,
        paid: true,
        message: donation ? `The money was received. Receipt ${donation.receiptNo} is recorded.` : `The money was received (${captured.id}) and is recorded.`,
      });
      return;
    }
    const held = payments.find((p) => p.status === "authorized");
    res.json({
      success: true,
      paid: false,
      message: held
        ? `Payment ${held.id} is approved by the bank but not captured. Capture it in Razorpay, or turn on automatic capture there.`
        : payments.length
          ? "Razorpay has only failed tries for this payment. No money was received."
          : "Nobody paid on this order. No money was received.",
    });
  } catch (error) {
    console.error("checkPaymentAttempt error:", error);
    res.status(500).json({ success: false, message: "The payment could not be checked. Please try again." });
  }
}

/** GET /api/finance/online/settlements: transfers from Razorpay to the bank, with the bank line they match. */
export async function listSettlements(req: Request, res: Response): Promise<void> {
  try {
    const page = readPagination(req) || { page: 1, limit: 20, skip: 0 };
    const [data, total, open] = await Promise.all([
      Settlement.find().select("-paymentIds").sort({ settledAt: -1 }).skip(page.skip).limit(page.limit).populate("bankLineId", "date narration reference").lean(),
      Settlement.countDocuments(),
      Settlement.aggregate([
        { $match: { bankLineId: { $exists: false } } },
        { $group: { _id: null, count: { $sum: 1 }, amountPaise: { $sum: "$amountPaise" } } },
      ]),
    ]);
    res.json({ success: true, data, pagination: paginationMeta(page, total), notInBank: { count: open[0]?.count || 0, amountPaise: open[0]?.amountPaise || 0 } });
  } catch (error) {
    console.error("listSettlements error:", error);
    res.status(500).json({ success: false, message: "Could not load the settlements" });
  }
}

/** POST /api/finance/online/settlements/fetch */
export async function fetchSettlementsNow(_req: Request, res: Response): Promise<void> {
  try {
    const count = await fetchSettlements();
    res.json({ success: true, message: count ? `${count} settlement${count === 1 ? "" : "s"} read from Razorpay.` : "Razorpay has no settlements yet." });
  } catch (e: any) {
    console.error("fetchSettlementsNow:", e?.error?.description || e?.message || e);
    res.status(502).json({ success: false, message: "Razorpay could not be asked now. Please try again in a few minutes." });
  }
}

/** GET /api/finance/online/membership-fees: fees paid online before the finance module recorded them. */
export async function countMissingMembershipFees(_req: Request, res: Response): Promise<void> {
  try {
    const members = await membersWithoutLedger();
    res.json({
      success: true,
      data: { count: members.length, amountRupees: members.reduce((sum, m) => sum + (m.lastPayment?.amount || 0), 0) },
    });
  } catch (error) {
    console.error("countMissingMembershipFees error:", error);
    res.status(500).json({ success: false, message: "Could not check the membership fees" });
  }
}

/** POST /api/finance/online/membership-fees: adds them to the books, each one once. */
export async function addMissingMembershipFees(req: Request, res: Response): Promise<void> {
  try {
    const members = (await membersWithoutLedger()).slice(0, 200);
    for (const member of members) await postMembershipFee(member);
    const left = (await membersWithoutLedger()).length;
    await logAudit({
      req,
      action: "finance.ledger:membership_fees",
      resourceType: "ledger",
      resourceId: "membership_fees",
      after: { added: members.length - left, left },
    });
    res.json({
      success: left === 0,
      message: left ? `${left} membership fees are still missing. Press the button again.` : `${members.length} membership fees are now in the books.`,
    });
  } catch (error) {
    console.error("addMissingMembershipFees error:", error);
    res.status(500).json({ success: false, message: "The membership fees could not be added" });
  }
}

/** GET /api/finance/online/disputes */
export async function listDisputes(_req: Request, res: Response): Promise<void> {
  try {
    const data = await PaymentDispute.find().sort({ lastEventAt: -1 }).limit(100).populate("donationId", "receiptNo donorName").lean();
    res.json({ success: true, data });
  } catch (error) {
    console.error("listDisputes error:", error);
    res.status(500).json({ success: false, message: "Could not load the disputes" });
  }
}
