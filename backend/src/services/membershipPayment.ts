import type { Request } from "express";
import { razorpayInstance } from "../config/razorpay.js";
import { MEMBERSHIP_ANNUAL_FEES, expectedMembershipFee, type MembershipTier } from "../config/membership.js";
import { invalidateCache } from "../middlewares/cache.js";
import { Contact } from "../models/Contact.js";
import { LedgerEntry } from "../models/LedgerEntry.js";
import { Member, type IMember, type MemberCategory } from "../models/Member.js";
import { PaymentEvent } from "../models/PaymentEvent.js";
import { PendingMembership } from "../models/PendingMembership.js";
import { Verification } from "../models/Verification.js";
import { calculateMembershipExpiry, calculateMembershipRenewalExpiry } from "../utils/dateUtils.js";
import { escapeRegex } from "../utils/escapeRegex.js";
import { getNextMemberNumber, getNextReceiptNumber } from "../utils/idGenerator.js";
import { keepAlive } from "../utils/keepAlive.js";
import { phoneDigits, readMemberSession, readPhoneProof } from "../utils/memberSession.js";
import { accountNameFor, accountRecords, changeAccountContact, contactOfAnotherPerson, memberDocumentName, photoOnRecord, realEmail, realPhone } from "./accountService.js";
import { sendMembershipCardEmail } from "./emailService.js";
import { postPaymentLedgerOnce } from "./paymentLedger.js";
import {
  existingMembershipMessage,
  findExistingMembership,
  recordRenewalVerification,
  renewalStart,
} from "./membershipRules.js";

/**
 * Turning a membership payment into a membership, once per payment.
 *
 * The browser asks for it right after paying. If the browser was closed, Razorpay's webhook does the same,
 * or the next sign-in or application of that person, from the form kept when the payment was started.
 */

const CATEGORY_CODES: Record<MembershipTier, string> = { Blue: "BL", Yellow: "YL", Green: "GR", Orange: "OR" };

/** Marks a membership made without the browser, until the browser's own request adds the uploaded files. */
const WITHOUT_BROWSER = "recordedWithoutBrowser";

export const findMemberByNo = (memberNo: string) =>
  Member.findOne({ memberNo: { $regex: new RegExp(`^${escapeRegex(String(memberNo).trim())}$`, "i") } });

export interface MembershipPlan {
  tier: MembershipTier;
  years: number;
  fee: number;
  isRenewal: boolean;
  memberNo: string;
}

/** True when ISLAH's server created this Razorpay order for a membership and not for a donation. */
export function isMembershipOrder(notes: any): boolean {
  return String(notes?.isMembership) === "true" || String(notes?.isRenewal) === "true";
}

/** What the order was created for. The order decides, never the browser's later request. */
export function membershipPlanOf(notes: any): MembershipPlan | null {
  if (!isMembershipOrder(notes)) return null;
  const tier = notes.category ?? notes.tier;
  const fee = expectedMembershipFee(tier, notes.years);
  if (fee === null) return null;
  return {
    tier: tier as MembershipTier,
    years: Number(notes.years),
    fee,
    isRenewal: String(notes.isRenewal) === "true",
    memberNo: String(notes.memberNo || ""),
  };
}

export type MembershipOutcome =
  | { ok: true; member: IMember; already: boolean }
  | { ok: false; status: number; code?: string; message: string };

// ── One request at a time per payment ───────────────────────────────────────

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

// ── Applying the payment ─────────────────────────────────────────────────────

interface MembershipPayment {
  plan: MembershipPlan;
  memberData: Record<string, any>;
  paymentId: string;
  orderId: string;
  /** What the order was for, in rupees. */
  paidRupees: number;
  /** The payer's own request; absent when the webhook or a later visit applies the payment. */
  req?: Request;
}

/**
 * Creates or renews the membership this payment was for. Safe to call again for the same payment:
 * it then returns the membership already made.
 */
export async function applyMembershipPayment(payment: MembershipPayment): Promise<MembershipOutcome> {
  const { plan, paymentId, orderId, paidRupees, req } = payment;
  if (Math.abs(paidRupees - plan.fee) > 0.01) {
    return {
      ok: false,
      status: 400,
      message: `Payment amount does not match the membership plan. Please contact ISLAH with your payment ID (${paymentId}).`,
    };
  }

  // A retry (network drop, double click, refresh) must not create a second membership
  // or extend the same membership twice for one payment.
  const applied = await Member.findOne({ transactionId: paymentId });
  if (applied) {
    await postMembershipFee(applied);
    return { ok: true, member: await addBrowserDetails(applied, payment), already: true };
  }

  if (!(await claimMembershipPayment(paymentId))) {
    return {
      ok: false,
      status: 409,
      code: "STILL_PROCESSING",
      message: `Your payment (${paymentId}) is still being processed. Please wait a minute, then check your membership status.`,
    };
  }

  try {
    const outcome = plan.isRenewal ? await renew(payment) : await enrol(payment);
    if (!outcome.ok) {
      await releaseMembershipClaim(paymentId);
      return outcome;
    }
    await PaymentEvent.updateOne(
      { eventId: `member_verify_${paymentId}` },
      { status: "processed", processedAt: new Date() }
    );
    await PendingMembership.deleteOne({ orderId });
    invalidateCache("members");
    invalidateCache("community");
    const { member } = outcome;
    await postMembershipFee(member);
    if (member.email) {
      keepAlive(
        sendMembershipCardEmail(member.email, {
          name: member.name,
          memberNo: member.memberNo,
          category: member.category,
          validTill: member.validTill.toISOString().split("T")[0],
          annualFee: member.annualFee,
          receiptNo: member.receiptNo,
          language: member.metadata?.preferredLanguage,
        })
      ).catch((e) => console.warn("Membership email failed:", e));
    }
    return outcome;
  } catch (e) {
    await releaseMembershipClaim(paymentId);
    throw e;
  }

  async function renew({ memberData }: MembershipPayment): Promise<MembershipOutcome> {
    const member = await findMemberByNo(plan.memberNo);
    if (!member) {
      return {
        ok: false,
        status: 404,
        message: `Membership ID not found. Your payment (${paymentId}) is safe. Please contact ISLAH to apply it.`,
      };
    }
    member.lastPayment = {
      type: "Renewal",
      paidAt: new Date(),
      from: renewalStart(member.validTill),
      years: plan.years,
      amount: plan.fee,
    };
    member.validTill = calculateMembershipRenewalExpiry(member.validTill, plan.years);
    member.membershipPeriod = plan.years;
    // "Change plan & renew" pays the new tier's price, so the card moves to that tier.
    member.category = plan.tier as MemberCategory;
    member.annualFee = MEMBERSHIP_ANNUAL_FEES[plan.tier];
    member.status = "Active";
    member.receiptNo = await getNextReceiptNumber();
    member.paymentMode = "Razorpay / Online";
    member.transactionId = paymentId;
    // New card, certificate and receipt: they carry the member's present name and photo.
    if (!member.photoUrl && member.category !== "Orange") member.photoUrl = (await photoOnRecord(member)) || undefined;
    member.issued = { name: member.name, photoUrl: member.photoUrl };
    if (req) await updateContactDetails(member, memberData, req);
    else {
      member.metadata = { ...(member.metadata || {}), [WITHOUT_BROWSER]: true };
      member.markModified("metadata");
    }
    await member.save();
    await recordRenewalVerification(member, member.receiptNo, plan.fee);
    return { ok: true, member, already: false };
  }

  async function enrol({ memberData }: MembershipPayment): Promise<MembershipOutcome> {
    const phone = String(memberData.mobile || memberData.phone || "").trim();
    const email = String(memberData.email || "").trim();
    const typedName = String(memberData.fullName || memberData.name || "").trim();
    // create-order already refuses a second membership; this catches an order made with other
    // details than the form sends. The payment stays on record for ISLAH to refund or apply.
    const duplicate = await findExistingMembership(email, phone);
    if (duplicate) {
      return {
        ok: false,
        status: 409,
        code: "MEMBERSHIP_EXISTS",
        message: `${existingMembershipMessage(duplicate)} Your payment (${paymentId}) is safe. Please contact ISLAH and it will be refunded or applied to your membership.`,
      };
    }
    if (!phone || !email || (plan.tier === "Orange" && !typedName)) {
      return {
        ok: false,
        status: 400,
        message: `Some details of the membership form are missing. Your payment (${paymentId}) is safe. Please contact ISLAH to complete your membership.`,
      };
    }

    const memberNo = await getNextMemberNumber(CATEGORY_CODES[plan.tier]);
    const receiptNo = await getNextReceiptNumber();
    const certificateNo = `CERT-${memberNo}`;
    const validFrom = new Date();
    const consent = memberData.consentDisplay;
    const name = plan.tier === "Orange" ? typedName : await accountNameFor({ phone, email }, typedName);
    // The photo the person already has comes first; the form's photo is used when there is none.
    const photoUrl = (plan.tier !== "Orange" && (await photoOnRecord({ phone, email, name }))) || memberData.photoUrl;
    const member = await new Member({
      memberNo,
      name,
      issued: { name, photoUrl },
      fatherName: memberData.fatherName,
      category: plan.tier,
      // Per-year fee of the tier; the total paid is annualFee × membershipPeriod.
      annualFee: MEMBERSHIP_ANNUAL_FEES[plan.tier],
      membershipPeriod: plan.years,
      email,
      phone,
      countryCode: memberData.countryCode || "+91",
      state: memberData.state || "Not Specified",
      district: memberData.district || "Not Specified",
      address: memberData.address,
      pincode: memberData.pincode,
      consentDisplay: consent || "private",
      isPublicConsent: consent === "public" || consent === "yes" || Boolean(memberData.isPublicConsent),
      status: "Active",
      validFrom,
      validTill: calculateMembershipExpiry(validFrom, plan.years),
      receiptNo,
      certificateNo,
      lastPayment: { type: "New Membership", paidAt: validFrom, from: validFrom, years: plan.years, amount: plan.fee },
      photoUrl,
      metadata: { ...(memberData.metadata || {}), ...(req ? {} : { [WITHOUT_BROWSER]: true }) },
      paymentMode: "Razorpay / Online",
      transactionId: paymentId,
    }).save();

    // Card, certificate and receipt numbers can be checked on the website.
    const common = { issuedTo: member.name, issueDate: validFrom, status: "Verified" };
    const place = { memberNo, certificateNo, category: plan.tier, district: member.district, state: member.state };
    const certificate = {
      ...common,
      documentType: "membership_certificate",
      title: `Official Membership Certificate - ${plan.tier}`,
      validTill: member.validTill,
    };
    const documents = [
      { ...certificate, documentNo: memberNo, details: { ...place, transactionId: paymentId, orderId } },
      { ...certificate, documentNo: certificateNo, details: place },
      {
        ...common,
        documentNo: receiptNo,
        documentType: "donation_receipt",
        title: `Membership Fee Receipt - ${plan.tier}`,
        details: { receiptNo, memberNo, amount: plan.fee, transactionId: paymentId },
      },
    ];
    for (const doc of documents) {
      await Verification.findOneAndUpdate({ documentNo: doc.documentNo }, doc, { upsert: true, setDefaultsOnInsert: true });
    }
    return { ok: true, member, already: false };
  }
}

/** The fee in the finance books, once per payment. A membership must not fail because of it. */
export async function postMembershipFee(member: IMember): Promise<boolean> {
  const paid = member.lastPayment;
  const paymentId = member.transactionId;
  if (!paymentId?.startsWith("pay_") || !(Number(paid?.amount) > 0)) return false;
  try {
    return await postPaymentLedgerOnce(paymentId, {
      on: new Date(paid!.paidAt),
      amountPaise: Math.round(Number(paid!.amount) * 100),
      type: "membership_fee",
      head: member.category === "Orange" ? "organizational_membership" : "individual_membership",
      sourceType: "member",
      sourceId: member._id,
      workAreaId: "GEN",
      fundType: "general",
      createdBy: "membership_payment",
    });
  } catch (e) {
    console.warn(`Membership fee ${paymentId} is not in the ledger yet:`, e);
    return false;
  }
}

/** Members whose latest online fee is not in the finance books: those from before fees were posted. */
export async function membersWithoutLedger(): Promise<IMember[]> {
  const members = await Member.find({ transactionId: /^pay_/, "lastPayment.amount": { $gt: 0 } }).limit(5000);
  const keys = members.map((m) => `rzp_pay_${m.transactionId}`);
  const posted = new Set(await LedgerEntry.distinct("idempotencyKey", { idempotencyKey: { $in: keys } }));
  return members.filter((m) => !posted.has(`rzp_pay_${m.transactionId}`));
}

/**
 * Contact details confirmed in the renewal form. Anyone may pay a renewal for a membership ID, but only
 * the member signed in by OTP may change its details, and a new mobile needs its own OTP.
 * The person's earlier donations and applications move to the new contact with them, or they would be lost
 * from My Account; the receipts still print the contact they were issued with.
 */
async function updateContactDetails(member: IMember, memberData: Record<string, any>, req: Request): Promise<void> {
  if (readMemberSession(req)?.memberId !== String(member._id)) return;
  const records = await accountRecords(req);
  // A contact that is already someone else's is left out; the renewal itself goes through.
  const free = async (kind: "phone" | "email", value: string) => Boolean(records) && !(await contactOfAnotherPerson(records!, kind, value));
  if (typeof memberData.email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(memberData.email.trim())) {
    const newEmail = memberData.email.trim().toLowerCase();
    if (newEmail !== String(member.email || "").toLowerCase() && (await free("email", newEmail))) {
      await changeAccountContact(records!, "email", realEmail(member.email), newEmail);
      member.email = newEmail;
    }
  }
  const newPhone = phoneDigits(typeof memberData.phone === "string" ? memberData.phone : "");
  if (newPhone.length === 10 && newPhone !== phoneDigits(member.phone)) {
    const proof = readPhoneProof(memberData.phoneProof);
    if (proof && proof.memberId === String(member._id) && proof.phone === newPhone && (await free("phone", newPhone))) {
      await changeAccountContact(records!, "phone", realPhone(member.phone), newPhone);
      member.phone = newPhone;
    }
  }
}

/** The webhook was faster than the browser: add what only the browser has (photo, files, confirmed contact). */
async function addBrowserDetails(member: IMember, { plan, memberData, req }: MembershipPayment): Promise<IMember> {
  if (!req || !member.metadata?.[WITHOUT_BROWSER]) return member;
  if (plan.isRenewal) {
    await updateContactDetails(member, memberData, req);
  } else {
    if (memberData.photoUrl && !member.photoUrl) {
      member.photoUrl = memberData.photoUrl;
      member.issued = { name: memberDocumentName(member), photoUrl: memberData.photoUrl };
    }
    member.metadata = { ...member.metadata, ...(memberData.metadata || {}) };
  }
  const { [WITHOUT_BROWSER]: _done, ...metadata } = member.metadata!;
  member.metadata = metadata;
  member.markModified("metadata");
  await member.save();
  invalidateCache("members");
  invalidateCache("community");
  return member;
}

// ── The form, kept from "pay" until the membership exists ───────────────────

const FORM_FIELDS = [
  "name", "fullName", "fatherName", "email", "phone", "mobile", "countryCode", "state", "district",
  "address", "pincode", "consentDisplay", "isPublicConsent", "metadata",
] as const;

export async function keepMembershipForm(orderId: string, notes: any, form: unknown): Promise<void> {
  const given = form && typeof form === "object" && !Array.isArray(form) ? (form as Record<string, any>) : {};
  let memberData: Record<string, any> = Object.fromEntries(
    FORM_FIELDS.filter((k) => given[k] !== undefined && given[k] !== null).map((k) => [k, given[k]])
  );
  if (JSON.stringify(memberData).length > 60_000) memberData = {};
  for (const k of ["name", "email", "phone"]) memberData[k] ??= notes?.[k];
  const member = notes?.memberNo ? await findMemberByNo(String(notes.memberNo)) : null;
  await PendingMembership.create({
    orderId,
    phone: phoneDigits(member?.phone || memberData.mobile || memberData.phone),
    email: String(member?.email || memberData.email || "").trim().toLowerCase(),
    memberNo: member?.memberNo,
    memberData,
  });
}

/** Applies a captured payment without the browser: from the webhook, or when the person comes back. */
export async function applyPaidOrder(order: any, payment: any): Promise<MembershipOutcome> {
  const plan = membershipPlanOf(order.notes);
  const form = await PendingMembership.findOne({ orderId: order.id });
  const memberData: Record<string, any> = form?.memberData || {
    name: order.notes?.name,
    email: order.notes?.email || payment.email,
    phone: order.notes?.phone || payment.contact,
  };
  const outcome: MembershipOutcome = plan
    ? await applyMembershipPayment({
        plan,
        memberData,
        paymentId: payment.id,
        orderId: order.id,
        paidRupees: Number(order.amount) / 100,
      })
    : { ok: false, status: 400, message: "The membership plan of this payment is not known." };
  if (!outcome.ok && outcome.code !== "STILL_PROCESSING") {
    await tellStaffAboutPayment(payment.id, outcome.message, { ...memberData, memberNo: plan?.memberNo });
    await PendingMembership.deleteOne({ orderId: order.id });
  }
  return outcome;
}

/**
 * Someone signs in or applies again: finish a payment of theirs that never became a membership.
 * Returns that membership, or null when there is nothing to finish.
 */
export async function finishPaidMembership(contact: {
  phone?: unknown;
  email?: unknown;
  memberNo?: unknown;
}): Promise<{ member: IMember; paymentId: string } | null> {
  const phone = phoneDigits(String(contact.phone || ""));
  const email = String(contact.email || "").trim().toLowerCase();
  const memberNo = String(contact.memberNo || "").trim().toUpperCase();
  const or = [
    ...(phone.length === 10 ? [{ phone }] : []),
    ...(email.includes("@") ? [{ email }] : []),
    ...(memberNo ? [{ memberNo }] : []),
  ];
  if (!or.length) return null;
  try {
    for (const form of await PendingMembership.find({ $or: or }).sort({ createdAt: -1 }).limit(3)) {
      const payments: any = await razorpayInstance.orders.fetchPayments(form.orderId);
      const paid = (payments?.items || []).find((p: any) => p.status === "captured");
      if (!paid) continue;
      const order: any = await razorpayInstance.orders.fetch(form.orderId);
      const outcome = await applyPaidOrder(order, paid);
      if (outcome.ok) return { member: outcome.member, paymentId: paid.id };
    }
  } catch (e: any) {
    // Only a second chance: signing in and paying must work without it.
    console.warn("Unfinished membership check failed:", e?.error?.description || e?.message || e);
  }
  return null;
}

/** Puts a payment that could not be used in the CMS inbox, once, so staff can refund or apply it. */
export async function tellStaffAboutPayment(
  paymentId: string,
  problem: string,
  person: { name?: string; fullName?: string; email?: string; phone?: string; mobile?: string; memberNo?: string }
): Promise<void> {
  try {
    await Contact.updateOne(
      { referenceNumber: paymentId, enquiryType: "Payment" },
      {
        $setOnInsert: {
          name: person.fullName || person.name || person.memberNo || "Name not known",
          email: person.email || "Not given",
          phone: person.mobile || person.phone || "Not given",
          subject: "Membership payment needs attention",
          message: `Payment ${paymentId} was received but no membership was made. ${person.memberNo ? `Membership ID: ${person.memberNo}. ` : ""}Reason: ${problem}`,
          source: "Other",
          status: "Unread",
        },
      },
      { upsert: true, setDefaultsOnInsert: true }
    );
  } catch (e) {
    console.error(`Could not note payment ${paymentId} for staff:`, e);
  }
}
