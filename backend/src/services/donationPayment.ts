import { invalidateCache } from "../middlewares/cache.js";
import { Donation, type IDonation } from "../models/Donation.js";
import { Patient } from "../models/Patient.js";
import { PaymentAttempt } from "../models/PaymentAttempt.js";
import { Verification } from "../models/Verification.js";
import { inferIncomeHead } from "../config/financeTaxonomy.js";
import { getNextDonationReference, getNextReceiptNumber } from "../utils/idGenerator.js";
import { keepAlive } from "../utils/keepAlive.js";
import { accountNameFor, realEmail } from "./accountService.js";
import { postPaymentLedgerOnce } from "./paymentLedger.js";
import { isEmailConfigured, sendAdminInboundNotificationEmail, sendReceiptEmail } from "./emailService.js";

/**
 * Turning a paid Razorpay order into a donation, once per payment.
 *
 * The browser asks for it right after paying and Razorpay's webhook reports the same payment, in any order.
 * Both come here, so the receipt, the appreciation letter, the ledger entry and the email are the same and
 * are made once, also when the donor closed the browser: the form was kept when the payment was started.
 */

/** Marks a donation recorded without the browser, until the browser's own request adds the uploaded files. */
const WITHOUT_BROWSER = "recordedWithoutBrowser";
const FORM_LIMIT = 60_000;
const FORM_KEPT_MS = 7 * 24 * 60 * 60 * 1000;
/** The Donation model's own minimum: a smaller payment could be taken but not recorded. */
export const MIN_DONATION_RUPEES = 10;

const FORM_FIELDS = [
  "donorName", "donorType", "email", "phone", "countryCode", "address", "city", "state", "pincode", "financialType",
  "frequency", "reminder", "recurringPledge", "pledgeMonths", "taxExemption", "pan", "patientSlug", "websiteConsent",
  "isPublicConsent", "workAreaId", "initiativeId", "metadata",
];

const isObject = (v: unknown): v is Record<string, any> => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, max = 200) => (typeof v === "string" || typeof v === "number" ? String(v).trim().slice(0, max) : "");

/** True when a Mongo insert failed because this Razorpay payment is already recorded. */
const isDuplicatePaymentError = (e: any) =>
  e?.code === 11000 && Boolean(e?.keyPattern?.razorpayPaymentId || String(e?.message || "").includes("razorpayPaymentId"));

/** Notes the started payment, with the donation form. Must never stop the payment itself. */
export async function keepPaymentAttempt(p: {
  orderId: string;
  kind: "donation" | "membership";
  amountPaise: number;
  notes: any;
  form?: unknown;
}): Promise<void> {
  const notes = isObject(p.notes) ? p.notes : {};
  let form: Record<string, any> | undefined;
  if (isObject(p.form)) {
    const given = p.form;
    form = Object.fromEntries(FORM_FIELDS.filter((k) => given[k] !== undefined && given[k] !== null).map((k) => [k, given[k]]));
    if (JSON.stringify(form).length > FORM_LIMIT) form = undefined;
  }
  await PaymentAttempt.create({
    orderId: p.orderId,
    kind: p.kind,
    amountPaise: p.amountPaise,
    name: text(form?.donorName || notes.donorName || notes.name),
    email: text(form?.email || notes.email).toLowerCase(),
    phone: text(form?.phone || notes.phone, 30),
    purpose: text(p.kind === "membership" ? `${notes.category ?? notes.tier ?? ""} membership` : notes.cause || form?.financialType || notes.financialType),
    form,
  });
  // Forms hold personal details, so unused ones do not stay longer than a payment can still arrive.
  keepAlive(
    PaymentAttempt.updateMany(
      { createdAt: { $lt: new Date(Date.now() - FORM_KEPT_MS) }, form: { $exists: true } },
      { $unset: { form: 1 } }
    )
  ).catch(() => undefined);
}

export async function markAttemptPaid(orderId: string | undefined, paymentId: string): Promise<void> {
  if (!orderId) return;
  await PaymentAttempt.updateOne({ orderId }, { $set: { status: "paid", paymentId }, $unset: { form: 1, failureReason: 1 } });
}

/** Adds a donation to its patient's raised total exactly once, however many times the payment is processed. */
export async function creditPatientOnce(donation: { _id: any; patientSlug?: string; amount: number }) {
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

/** Sends the receipt and appreciation letter once; a retry after a failed send tries again. */
async function emailReceiptOnce(donation: IDonation): Promise<void> {
  const email = realEmail(donation.email);
  if (!email || donation.paymentStatus !== "Success") return;
  const claim = await Donation.updateOne(
    { _id: donation._id, receiptEmailSentAt: { $exists: false } },
    { $set: { receiptEmailSentAt: new Date() } }
  );
  if (claim.modifiedCount !== 1) return;
  const sent = await sendReceiptEmail(email, {
    donorName: donation.donorName,
    donorType: donation.donorType,
    email,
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
    donationRef: donation.donationNo,
    certificateNo: donation.certificateNo,
    frequency: donation.frequency,
    language: donation.metadata?.preferredLanguage,
    purpose: typeof donation.metadata?.purpose === "string" ? donation.metadata.purpose : undefined,
  }).catch((e) => {
    console.warn("Donation receipt email failed:", e);
    return false;
  });
  // Not sent after all: the CMS must not list it as sent.
  if (!sent) await Donation.updateOne({ _id: donation._id }, { $unset: { receiptEmailSentAt: 1 } });
}

/** The form for a payment reported by Razorpay: the kept copy, or what the order itself says. */
async function formFor(orderId: string | undefined, notes: any, payment: any): Promise<Record<string, any>> {
  const kept = orderId ? await PaymentAttempt.findOne({ orderId }).select("form").lean() : null;
  if (isObject(kept?.form)) return { ...kept!.form };
  return {
    ...Object.fromEntries(FORM_FIELDS.filter((k) => k !== "metadata" && notes?.[k]).map((k) => [k, notes[k]])),
    email: notes?.email || payment.email,
    phone: notes?.phone || payment.contact,
    taxExemption: Boolean(notes?.pan),
  };
}

export interface DonationPayment {
  paymentId: string;
  orderId?: string;
  paidRupees: number;
  /** From the browser, after its signature was checked. Without it the kept form is used. */
  browser?: { form: Record<string, any>; signature: string };
  /** The order's notes and Razorpay's payment, when the webhook reports it. */
  notes?: any;
  payment?: any;
}

export interface RecordedDonation {
  donation: IDonation;
  /** The donor's account name (individuals): a known mobile or email keeps its own name. */
  accountName?: string;
}

export async function recordDonationPayment(p: DonationPayment): Promise<RecordedDonation> {
  const { paymentId, orderId } = p;
  const form = p.browser?.form ?? (await formFor(orderId, p.notes, p.payment || {}));
  // Structured answers from the Donation & Community Support Form (recognition, programme, etc.)
  const answers: Record<string, any> = isObject(form.metadata) ? { ...form.metadata } : {};
  let donorName = text(form.donorName);
  let accountName: string | undefined;

  // One name per person: a known mobile number or email keeps its account's name, whatever was typed.
  // The receipt for a tax deduction carries the legal name on the PAN instead.
  if (form.donorType !== "Corporate") {
    accountName = await accountNameFor(form, answers.fullName || donorName, paymentId);
    answers.fullName = accountName;
    delete answers.displayName;
    donorName = (form.taxExemption && text(answers.legalName)) || accountName;
  }

  let donation: IDonation | null = null;
  // True once this payment's form was saved (or the money was returned): sending the same payment again
  // must not change the name, PAN or status on a receipt that is already issued.
  let settled = false;

  // A second attempt only runs when a parallel request inserted this payment between our read and write.
  for (let attempt = 0; attempt < 2 && !donation; attempt++) {
    const existing = await Donation.findOne({ $or: [{ razorpayPaymentId: paymentId }, { transactionId: paymentId }] });
    settled = Boolean(existing && (existing.metadata?.source || existing.paymentStatus !== "Success"));
    if (existing && settled) {
      donation = p.browser ? await addBrowserFiles(existing, form, answers) : existing;
      break;
    }

    const receiptNo = existing?.receiptNo || (await getNextReceiptNumber());
    const fields = {
      receiptNo,
      certificateNo: existing?.certificateNo || receiptNo.replace(/RCPT|REC/i, "CERT"),
      donationNo: existing?.donationNo?.startsWith("ISLAH-DON") ? existing.donationNo : await getNextDonationReference(),
      donorName: donorName || "Anonymous Donor",
      donorType: form.donorType === "Corporate" ? "Corporate" : "Individual",
      email: text(form.email).toLowerCase() || "offline-donor@islahwelfare.org",
      phone: text(form.phone, 30) || "0000000000",
      countryCode: text(form.countryCode, 8) || "+91",
      address: text(form.address, 500) || [form.city, form.state].map((v) => text(v)).filter(Boolean).join(", ") || "Online Supporter",
      city: text(form.city) || "Not Specified",
      state: text(form.state) || "Not Specified",
      pincode: text(form.pincode, 12) || "000000",
      financialType: text(form.financialType) || "General Donation",
      incomeHead: inferIncomeHead({ donorType: form.donorType, financialType: text(form.financialType) }),
      frequency: ["Monthly", "Quarterly", "Yearly"].includes(form.frequency) ? form.frequency : "One Time",
      amount: p.paidRupees,
      taxExemption: Boolean(form.taxExemption),
      pan: form.pan ? text(form.pan, 20).toUpperCase() : undefined,
      panFileUrl: form.panFileUrl,
      donorPhotoUrl: form.donorPhotoUrl,
      patientSlug: text(form.patientSlug) || undefined,
      paymentMode: "Online",
      paymentStatus: "Success",
      source: "online",
      transactionId: paymentId,
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId,
      razorpaySignature: p.browser?.signature,
      websiteConsent: form.websiteConsent,
      isPublicConsent: form.websiteConsent === "Yes" || Boolean(form.isPublicConsent),
      recurringPledge: form.recurringPledge,
      pledgeMonths: form.pledgeMonths,
      reminder: ["Monthly", "Yearly"].includes(form.reminder) ? form.reminder : "None",
      // Money for a patient is healthcare; money for no particular work area is the general fund.
      workAreaId: text(form.workAreaId, 5) || (form.patientSlug ? "HLT" : "GEN"),
      initiativeId: text(form.initiativeId, 40) || undefined,
      notes: `Razorpay Order: ${orderId || "none"}`,
      // Without the form nothing is final yet: "source" stays empty so that the browser can still complete it.
      metadata: p.browser
        ? { ...answers, source: answers.source || "website" }
        : { ...answers, [WITHOUT_BROWSER]: true },
    };
    const next = existing ?? new Donation();
    next.set(fields);
    try {
      donation = await next.save();
    } catch (e: any) {
      if (attempt === 0 && !existing && isDuplicatePaymentError(e)) continue;
      throw e;
    }
  }
  if (!donation) throw new Error(`Donation for ${paymentId} could not be saved`);

  // If tied to a patient, credit the raised funds once.
  await creditPatientOnce(donation);

  // Receipt and appreciation letter can be checked on the website. Written once per issued receipt.
  const cause = donation.financialType;
  const write = (doc: Record<string, unknown>) => (settled ? { $setOnInsert: doc } : doc);
  const issued = { issuedTo: donation.donorName, issueDate: donation.createdAt || new Date(), status: "Verified" };
  const details = {
    receiptNo: donation.receiptNo,
    certificateNo: donation.certificateNo,
    amount: donation.amount,
    transactionId: paymentId,
  };
  const documents = [
    {
      ...issued,
      documentNo: donation.receiptNo,
      documentType: "donation_receipt",
      title: `${donation.taxExemption ? "Donation Receipt (Tax Documentation Requested)" : "Donation Receipt"} - ${cause}`,
      details: { ...details, pan: donation.pan, orderId },
    },
    {
      ...issued,
      documentNo: donation.certificateNo,
      documentType: "programme_certificate",
      title: `Donor Appreciation Certificate - ${cause}`,
      details,
    },
  ];
  if (donation.paymentStatus === "Success") {
    for (const doc of documents) {
      if (!doc.documentNo) continue;
      await Verification.findOneAndUpdate({ documentNo: doc.documentNo }, write(doc), {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true,
      });
    }
  }

  // Automatically post to append-only LedgerEntry (once per payment)
  try {
    await postPaymentLedgerOnce(paymentId, {
      type: "donation",
      amountPaise: Math.round(donation.amount * 100),
      head: cause,
      sourceType: "donation",
      sourceId: donation._id,
      workAreaId: donation.workAreaId || "GEN",
      initiativeId: donation.initiativeId,
      fundType: "general",
      createdBy: p.browser ? "payment_verification" : "razorpay_webhook",
    });
  } catch (ledgerErr) {
    console.warn("Ledger entry recording warning:", ledgerErr);
  }

  await markAttemptPaid(orderId, paymentId);
  invalidateCache("community");
  keepAlive(alertStaffOnce(donation)).catch((e) => console.warn("Donation alert failed:", e));
  // A record made from the order's few notes waits for the browser's full form before anything is emailed.
  if (donation.metadata?.source) keepAlive(emailReceiptOnce(donation)).catch((e) => console.warn("Receipt email status not saved:", e));

  return { donation, accountName };
}

/** The webhook was faster than the browser: only the files uploaded after paying are still missing. */
async function addBrowserFiles(donation: IDonation, form: Record<string, any>, answers: Record<string, any>): Promise<IDonation> {
  if (!donation.metadata?.[WITHOUT_BROWSER]) return donation;
  const { [WITHOUT_BROWSER]: _done, ...metadata } = donation.metadata;
  if (answers.orgLogoUrl && !metadata.orgLogoUrl) metadata.orgLogoUrl = answers.orgLogoUrl;
  donation.panFileUrl ||= form.panFileUrl;
  donation.donorPhotoUrl ||= form.donorPhotoUrl;
  donation.metadata = metadata;
  donation.markModified("metadata");
  return donation.save();
}

/** Razorpay's fee is known only from the webhook: gross, fee and net stay apart. The fee already includes GST. */
export async function savePaymentFee(payment: any): Promise<void> {
  const feePaise = Number(payment?.fee || 0);
  if (!(feePaise > 0)) return;
  const grossPaise = Number(payment.amount);
  await Donation.updateOne(
    {
      $and: [
        { $or: [{ razorpayPaymentId: payment.id }, { transactionId: payment.id }] },
        { $or: [{ feePaise: { $exists: false } }, { feePaise: 0 }] },
      ],
    },
    { $set: { grossPaise, feePaise, taxOnFeePaise: Number(payment.tax || 0), netPaise: grossPaise - feePaise } }
  );
}
