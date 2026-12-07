import { Member, type IMember } from "../models/Member.js";
import { escapeRegex } from "../utils/escapeRegex.js";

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
  return new Date(validTill).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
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
