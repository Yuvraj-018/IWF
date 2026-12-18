import crypto from "crypto";
import mongoose from "mongoose";
import { Otp } from "../models/Otp.js";
import { sendOtpEmail } from "./emailService.js";
import { isSmsConfigured, sendOtpSms } from "./smsService.js";

const OTP_TTL_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 30 * 1000;
const MAX_SENDS_PER_HOUR = 5;
const MAX_VERIFICATION_ATTEMPTS = 5;

/**
 * Test mode accepts the fixed code 123456 and prints codes to the console. It only applies while
 * APITxT is not configured: outside production always, in production only with OTP_TEST_MODE=true.
 * Setting APITXT_AUTH_KEY turns it off everywhere, so a live site never accepts the fixed code.
 */
export const OTP_TEST_CODE = "123456";
export function isOtpTestMode(): boolean {
  if (isSmsConfigured()) return false;
  return process.env.NODE_ENV !== "production" || process.env.OTP_TEST_MODE === "true";
}
if (process.env.NODE_ENV === "production" && !isSmsConfigured() && process.env.OTP_TEST_MODE === "true") {
  console.warn("⚠️  OTP_TEST_MODE is ON in production and APITXT_AUTH_KEY is not set: the fixed code 123456 is accepted.");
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
  purpose: "member_lookup" | "verify_phone" | "donor_lookup";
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
  if (input.phone && isSmsConfigured()) {
    const sms = await sendOtpSms(input.countryCode, input.phone, code);
    if (sms.ok) channels.push("sms");
  }
  if (input.email) {
    const sent = await sendOtpEmail(input.email, code).catch(() => false);
    if (sent) channels.push("email");
  }

  const testMode = isOtpTestMode();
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
