import { razorpayInstance } from "../config/razorpay.js";
import { Member, type IMember } from "../models/Member.js";
import { escapeRegex } from "../utils/escapeRegex.js";
import { expiryYearMonth, istYearMonth } from "../utils/dateUtils.js";
import { Verification } from "../models/Verification.js";

/**
 * Membership rules:
 *  - One membership per person: a new application is refused when a membership already exists
 *    for the same email or mobile number (active or expired — an expired one is renewed instead).
 *  - No mid-term renewal or plan change: the current period was paid at the current plan's price,
 *    so renewing or upgrading is only possible once the membership has expired.
 */

/** True while the paid period is still running (validity runs to the end of its last month). */
export function isMembershipCurrent(member: Pick<IMember, "validTill" | "status">): boolean {
  if (!member.validTill) return false;
  return member.status !== "Expired" && new Date(member.validTill).getTime() >= Date.now();
}

export function formatValidTill(validTill: Date | string | undefined): string {
  if (!validTill) return "";
  // The last day of the month the validity ends in, not the raw instant: older records end a few hours into the next one.
  const { year, month } = expiryYearMonth(new Date(validTill));
  return new Date(Date.UTC(year, month + 1, 0)).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** First day of the period a renewal paid now covers: after the running period, or this month if it has ended. */
export function renewalStart(currentExpiry: Date | undefined | null): Date {
  const now = new Date();
  if (currentExpiry && new Date(currentExpiry) > now) {
    const { year, month } = expiryYearMonth(new Date(currentExpiry));
    return new Date(Date.UTC(year, month + 1, 1));
  }
  const { year, month } = istYearMonth(now);
  return new Date(Date.UTC(year, month, 1));
}

/**
 * After a renewal, both numbers printed on the card (member ID and CERT-…) verify with the new expiry,
 * and the renewal's own fee receipt can be verified like the first one.
 */
export async function recordRenewalVerification(member: IMember, receiptNo: string, amount: number): Promise<void> {
  const title = `Official Membership Certificate - ${member.category}`;
  for (const documentNo of [member.memberNo, member.certificateNo || `CERT-${member.memberNo}`]) {
    await Verification.findOneAndUpdate(
      { documentNo },
      {
        $set: {
          documentType: "membership_certificate",
          title,
          issuedTo: member.name,
          validTill: member.validTill,
          status: "Verified",
          "details.category": member.category,
          "details.receiptNo": receiptNo,
        },
        $setOnInsert: { issueDate: member.validFrom, "details.memberNo": member.memberNo },
      },
      { upsert: true, setDefaultsOnInsert: true }
    );
  }
  await Verification.findOneAndUpdate(
    { documentNo: receiptNo },
    {
      $set: {
        documentType: "donation_receipt",
        title: `Membership Fee Receipt - ${member.category}`,
        issuedTo: member.name,
        issueDate: new Date(),
        status: "Verified",
        details: { receiptNo, memberNo: member.memberNo, amount },
      },
    },
    { upsert: true, setDefaultsOnInsert: true }
  );
}

export interface MembershipReceiptInfo {
  receiptNo: string;
  type: "New Membership" | "Renewal";
  amount: number;
  years: number;
  paidOn: string;
  from: string;
  till: string;
  paymentMode?: string;
  transactionId?: string;
}

/** Asks Razorpay once for an older membership's payment, and keeps the answer on the membership. */
async function paymentFromRazorpay(member: IMember): Promise<NonNullable<IMember["lastPayment"]> | null> {
  if (!/^pay_/.test(member.transactionId || "")) return null;
  try {
    const payment: any = await razorpayInstance.payments.fetch(member.transactionId!);
    if (payment?.status !== "captured" || payment.amount_refunded || !(Number(payment.amount) > 0)) return null;
    const years = member.membershipPeriod || 1;
    // The period paid for ends with the current validity; it began later than the membership if this was a renewal.
    const till = expiryYearMonth(new Date(member.validTill));
    const periodStart = new Date(Date.UTC(till.year, till.month + 1 - 12 * years, 1));
    const joined = istYearMonth(new Date(member.validFrom));
    const renewal = periodStart.getTime() > Date.UTC(joined.year, joined.month, 1);
    const lastPayment = {
      type: renewal ? ("Renewal" as const) : ("New Membership" as const),
      paidAt: new Date(Number(payment.created_at) * 1000),
      from: renewal ? periodStart : member.validFrom,
      years,
      amount: Number(payment.amount) / 100,
    };
    await Member.updateOne({ _id: member._id, transactionId: member.transactionId }, { $set: { lastPayment } });
    return lastPayment;
  } catch (e: any) {
    console.warn("Membership payment lookup failed:", e?.error?.description || e?.message || e);
    return null;
  }
}

/**
 * The latest membership payment, for the receipt in My Account. Members enrolled before payments were
 * kept in this form get it from their enrolment record, or from Razorpay, which knows what was really paid.
 * Without either there is no receipt: the plan's price is not proof of a payment.
 */
export async function membershipReceiptFor(member: IMember): Promise<MembershipReceiptInfo | null> {
  if (!member.receiptNo) return null;
  const base = {
    receiptNo: member.receiptNo,
    till: member.validTill.toISOString(),
    paymentMode: member.paymentMode,
    transactionId: member.transactionId,
  };
  const paid = member.lastPayment;
  if (paid?.paidAt && paid.amount) {
    return {
      ...base,
      type: paid.type,
      amount: paid.amount,
      years: paid.years,
      paidOn: paid.paidAt.toISOString(),
      from: paid.from.toISOString(),
    };
  }
  const enrolment = await Verification.exists({ documentNo: member.receiptNo, "details.memberNo": member.memberNo });
  if (!enrolment) {
    const found = await paymentFromRazorpay(member);
    return found && { ...base, ...found, paidOn: found.paidAt.toISOString(), from: found.from.toISOString() };
  }
  const years = member.membershipPeriod || 1;
  return {
    ...base,
    type: "New Membership",
    amount: member.annualFee * years,
    years,
    paidOn: member.validFrom.toISOString(),
    from: member.validFrom.toISOString(),
  };
}

export function renewalNotOpenMessage(member: Pick<IMember, "validTill">): string {
  const till = formatValidTill(member.validTill);
  return `Your membership is active${till ? ` till ${till}` : ""}. You can renew or change your plan once it expires.`;
}

/** Finds a membership registered with this email or mobile number (last 10 digits). */
export async function findExistingMembership(email?: string, phone?: string) {
  const or: any[] = [];
  const cleanEmail = String(email || "").trim();
  if (cleanEmail.includes("@")) {
    or.push({ email: { $regex: new RegExp(`^${escapeRegex(cleanEmail)}$`, "i") } });
  }
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length >= 10) {
    or.push({ phone: { $regex: `${escapeRegex(digits.slice(-10))}$` } });
  }
  if (or.length === 0) return null;
  return Member.findOne({ $or: or }).sort({ validTill: -1 });
}

export function existingMembershipMessage(member: Pick<IMember, "validTill" | "status">): string {
  if (isMembershipCurrent(member)) {
    const till = formatValidTill(member.validTill);
    return `A membership is already registered with this email or mobile number${till ? ` and is active till ${till}` : ""}. You can view your card under "Check Membership Status". Renewal opens once it expires.`;
  }
  return 'A membership is already registered with this email or mobile number and has expired. Please renew it under "Check Membership Status" instead of applying again — you keep the same membership ID.';
}
