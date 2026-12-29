import type { Request, Response } from "express";
import {
  accountRecords,
  changeAccountContact,
  contactOfAnotherPerson,
  realEmail,
  realPhone,
  type AccountRecords,
  type ContactKind,
} from "../services/accountService.js";
import { logAudit } from "../services/auditService.js";
import { sendContactChangedEmail } from "../services/emailService.js";
import { sendOtp, verifyOtp } from "../services/otpService.js";
import { OTP_PHONE_CHANGE_RULES, takeLimit, waitText } from "../services/sharedRateLimit.js";
import { invalidateCache } from "../middlewares/cache.js";
import { MEMBER_SESSION_MINUTES, readDonorSession, signDonorSession } from "../utils/memberSession.js";

/**
 * My Account: the signed-in person changes their mobile number or email. The code goes to the new number
 * or email, so nobody can move an account to a contact they do not hold, and a contact that is already
 * someone else's is refused: one mobile number and one email belong to one person.
 */

const WHAT: Record<ContactKind, string> = { phone: "mobile number", email: "email" };

/** Reads and checks the new contact. Sends the error itself and returns null when it cannot be used. */
async function readChange(req: Request, res: Response) {
  const fail = (status: number, message: string, code?: string) => {
    res.status(status).json({ success: false, message, ...(code ? { code } : {}) });
    return null;
  };
  const records = await accountRecords(req);
  if (!records) return fail(401, "Your session has ended. Please sign in again.", "OTP_REQUIRED");
  const kind: ContactKind = req.body?.email ? "email" : "phone";
  const value = kind === "email" ? realEmail(req.body.email) : realPhone(req.body?.phone);
  if (!value || (kind === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))) {
    return fail(400, kind === "email" ? "Enter a valid email address." : "Enter a valid 10-digit mobile number.");
  }
  const donor = records.member ? null : readDonorSession(req);
  const current = currentContact(records, donor, kind);
  if (value === current) return fail(400, `This is already your ${WHAT[kind]}.`);
  if (await contactOfAnotherPerson(records, kind, value)) {
    return fail(409, `This ${WHAT[kind]} is already registered with us for another person. Please use your own ${WHAT[kind]}.`, "CONTACT_TAKEN");
  }
  const who = records.member ? String(records.member._id) : donor?.phone ? `phone:${donor.phone}` : `email:${donor?.email}`;
  return { records, donor, kind, value, current, who, subject: `${who}:${kind}:${value}` };
}

function currentContact(records: AccountRecords, donor: { phone: string; email: string } | null, kind: ContactKind): string {
  const real = kind === "email" ? realEmail : realPhone;
  return real(records.member?.[kind] || donor?.[kind]);
}

/** { purpose: "change_contact", phone, countryCode } or { …, email } → code to the new number or email. */
export async function sendContactChangeOtp(req: Request, res: Response): Promise<void> {
  const change = await readChange(req, res);
  if (!change) return;
  const wait = await takeLimit(`otp-phone-change:${change.who}`, OTP_PHONE_CHANGE_RULES);
  if (wait) {
    res.status(429).json({
      success: false,
      message: `Too many codes requested. Please try again in ${waitText(wait)}.`,
      retryAfterSeconds: wait,
    });
    return;
  }
  const result = await sendOtp({
    purpose: "change_contact",
    subject: change.subject,
    memberId: change.records.member ? String(change.records.member._id) : undefined,
    ...(change.kind === "phone"
      ? { phone: change.value, countryCode: String(req.body.countryCode || "+91") }
      : { email: change.value }),
  });
  res.status(result.status).json(result);
}

/** { purpose: "change_contact", phone | email, code } → saves the new contact on all of the person's records. */
export async function confirmContactChange(req: Request, res: Response): Promise<void> {
  const change = await readChange(req, res);
  if (!change) return;
  const { records, donor, kind, value, current, subject } = change;
  const checked = await verifyOtp("change_contact", subject, String(req.body.code || ""));
  if (!checked.success) {
    res.status(400).json(checked);
    return;
  }
  const oldEmail = realEmail(records.member?.email || donor?.email);
  await changeAccountContact(records, kind, current, value, String(req.body.countryCode || ""));
  invalidateCache("members");
  invalidateCache("community");

  const id = records.member?.memberNo || records.donations[0]?.receiptNo || records.applications[0]?.applicationId || null;
  await logAudit({
    actor: { id: id || "donor", name: records.member?.name || "Donor" },
    action: "account.self:edit",
    resourceType: records.member ? "member" : "donor",
    resourceId: id,
    before: { [kind]: current },
    after: { [kind]: value },
    reason: `New ${WHAT[kind]} confirmed by OTP in My Account`,
  });
  // The old address hears of it, in case it was not the owner.
  if (oldEmail) sendContactChangedEmail(oldEmail, WHAT[kind]).catch((e) => console.warn("Contact change email failed:", e));

  // A donor's sign-in is tied to the contact itself, so a changed one needs a new session.
  const renewed = donor?.[kind] ? signDonorSession({ phone: donor.phone, email: donor.email, [kind]: value }) : undefined;
  res.json({
    success: true,
    message: `Your ${WHAT[kind]} is changed.`,
    ...(renewed ? { token: renewed, expiresInMinutes: MEMBER_SESSION_MINUTES } : {}),
  });
}
