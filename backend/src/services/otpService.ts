import crypto from "crypto";
import mongoose from "mongoose";
import { Otp } from "../models/Otp.js";
import { sendOtpEmail } from "./emailService.js";
import { OTP_DESTINATION_RULES, takeLimit, waitText } from "./sharedRateLimit.js";
import { isSmsConfigured, sendOtpSms } from "./smsService.js";

const OTP_TTL_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 30 * 1000;
const MAX_SENDS_PER_HOUR = 5;
const MAX_VERIFICATION_ATTEMPTS = 5;

/**
 * Test mode depends only on OTP_TEST_MODE=true. While it is on, no SMS or email is sent: the code is
 * printed to the server console and the fixed code 123456 is also accepted. When it is off, codes go
 * out by SMS (APITxT, if APITXT_AUTH_KEY is set) and/or email.
 */
export const OTP_TEST_CODE = "123456";
export function isOtpTestMode(): boolean {
  return String(process.env.OTP_TEST_MODE ?? "").trim().toLowerCase() === "true";
}
if (isOtpTestMode()) {
  console.warn(
    `⚠️  OTP_TEST_MODE is ON${process.env.NODE_ENV === "production" ? " in production" : ""}: no OTP SMS or email is sent and the fixed code ${OTP_TEST_CODE} is accepted.`
  );
}

function hashCode(key: string, code: string): string {
  const secret = process.env.OTP_SECRET || process.env.JWT_SECRET || "islah-otp";
  return crypto.createHmac("sha256", secret).update(`${key}:${code}`).digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

export interface SendOtpInput {
  purpose: "member_lookup" | "verify_phone" | "donor_lookup" | "change_contact";
  /** What the code is for: a member id, or member id + new phone. */
  subject: string;
  memberId?: mongoose.Types.ObjectId | string;
  phone?: string;
  countryCode?: string;
  email?: string;
}

export interface SendOtpResult {
  success: boolean;
  status: number;
  message: string;
  channels: Array<"sms" | "email" | "console">;
  retryAfterSeconds?: number;
  devHint?: string;
}

/** Creates a fresh code for the key, stores its hash and delivers it by SMS (APITxT) and/or email. */
export async function sendOtp(input: SendOtpInput): Promise<SendOtpResult> {
  const key = `${input.purpose}:${input.subject}`;
  const now = new Date();
  const existing = await Otp.findOne({ key });

  if (existing) {
    const sinceLast = now.getTime() - existing.lastSentAt.getTime();
    if (sinceLast < RESEND_COOLDOWN_MS) {
      const wait = Math.ceil((RESEND_COOLDOWN_MS - sinceLast) / 1000);
      return {
        success: false,
        status: 429,
        message: `Please wait ${wait} seconds before requesting another code.`,
        channels: [],
        retryAfterSeconds: wait,
      };
    }
    const inWindow = now.getTime() - existing.windowStartedAt.getTime() < 60 * 60 * 1000;
    if (inWindow && existing.sendCount >= MAX_SENDS_PER_HOUR) {
      return {
        success: false,
        status: 429,
        message: "Too many codes requested. Please try again in an hour.",
        channels: [],
      };
    }
  }

  // The same mobile or email can sit on several records, so it also has its own limit.
  const phone = String(input.phone || "").replace(/\D/g, "").slice(-10);
  const email = String(input.email || "").trim().toLowerCase();
  const phoneWait = phone ? await takeLimit(`otp-to:${phone}`, OTP_DESTINATION_RULES) : 0;
  const emailWait = email ? await takeLimit(`otp-to:${email}`, OTP_DESTINATION_RULES) : 0;
  const smsAllowed = Boolean(phone) && !phoneWait;
  const emailAllowed = Boolean(email) && !emailWait;
  if ((phone || email) && !smsAllowed && !emailAllowed) {
    const wait = Math.max(phoneWait, emailWait);
    return {
      success: false,
      status: 429,
      message: `Too many codes requested. Please try again in ${waitText(wait)}.`,
      channels: [],
      retryAfterSeconds: wait,
    };
  }

  const code = crypto.randomInt(100000, 1000000).toString();
  const inWindow = existing && now.getTime() - existing.windowStartedAt.getTime() < 60 * 60 * 1000;
  await Otp.findOneAndUpdate(
    { key },
    {
      $set: {
        key,
        purpose: input.purpose,
        codeHash: hashCode(key, code),
        memberId: input.memberId,
        attempts: 0,
        expiresAt: new Date(now.getTime() + OTP_TTL_MS),
        lastSentAt: now,
        sendCount: inWindow ? existing!.sendCount + 1 : 1,
        windowStartedAt: inWindow ? existing!.windowStartedAt : now,
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  const channels: SendOtpResult["channels"] = [];
  const testMode = isOtpTestMode();
  if (!testMode && input.phone && smsAllowed && isSmsConfigured()) {
    const sms = await sendOtpSms(input.countryCode, input.phone, code);
    if (sms.ok) channels.push("sms");
  }
  if (!testMode && input.email && emailAllowed) {
    const sent = await sendOtpEmail(input.email, code).catch(() => false);
    if (sent) channels.push("email");
  }

  if (testMode) {
    console.log(`\n🔐 [OTP test mode] ${key} → ${code} (or ${OTP_TEST_CODE}), valid 10 minutes\n`);
    channels.push("console");
  }

  if (channels.length === 0) {
    // Nothing was delivered: drop the code so the person can retry at once.
    await Otp.deleteOne({ key });
    return {
      success: false,
      status: 502,
      message: "We could not send the verification code right now. Please try again in a minute.",
      channels,
    };
  }

  return {
    success: true,
    status: 200,
    message: "Verification code sent.",
    channels,
    devHint: testMode ? `Test mode: use ${OTP_TEST_CODE}` : undefined,
  };
}

export interface VerifyOtpResult {
  success: boolean;
  message: string;
}

/** Checks a code; each code works once and allows a limited number of wrong tries. */
export async function verifyOtp(purpose: SendOtpInput["purpose"], subject: string, inputCode: string): Promise<VerifyOtpResult> {
  const key = `${purpose}:${subject}`;
  const code = String(inputCode || "").trim();
  if (!/^\d{6}$/.test(code)) return { success: false, message: "Enter the 6-digit code." };

  if (isOtpTestMode() && code === OTP_TEST_CODE) {
    await Otp.deleteOne({ key });
    return { success: true, message: "Verified (test mode)" };
  }

  // Count the attempt atomically so parallel guesses cannot exceed the limit.
  const record = await Otp.findOneAndUpdate(
    { key, expiresAt: { $gt: new Date() }, attempts: { $lt: MAX_VERIFICATION_ATTEMPTS } },
    { $inc: { attempts: 1 } },
    { new: true }
  );
  if (!record) {
    const stale = await Otp.findOne({ key });
    if (stale && stale.attempts >= MAX_VERIFICATION_ATTEMPTS) {
      return { success: false, message: "Too many wrong codes. Please request a new code." };
    }
    return { success: false, message: "This code has expired. Please request a new code." };
  }

  if (!safeEqual(record.codeHash, hashCode(key, code))) {
    const remaining = MAX_VERIFICATION_ATTEMPTS - record.attempts;
    return {
      success: false,
      message:
        remaining > 0
          ? `Incorrect code. ${remaining} attempt${remaining === 1 ? "" : "s"} left.`
          : "Too many wrong codes. Please request a new code.",
    };
  }

  // Single use: only the request that deletes the record succeeds.
  const used = await Otp.deleteOne({ _id: record._id, codeHash: record.codeHash });
  if (used.deletedCount !== 1) return { success: false, message: "This code was already used. Please request a new code." };
  return { success: true, message: "Verified" };
}
