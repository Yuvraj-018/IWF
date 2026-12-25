import crypto from "crypto";
import type { Request, Response, NextFunction } from "express";
import { RateLimit } from "../models/RateLimit.js";

export interface LimitRule {
  max: number;
  windowMs: number;
}

const MINUTE = 60 * 1000;
export const HOUR = 60 * MINUTE;

/** Codes sent to one mobile number or email, whoever asks. */
export const OTP_DESTINATION_RULES: LimitRule[] = [
  { max: 5, windowMs: HOUR },
  { max: 10, windowMs: 24 * HOUR },
];
/** Codes a signed-in member can send to new numbers when changing their mobile. */
export const OTP_PHONE_CHANGE_RULES: LimitRule[] = [{ max: 5, windowMs: HOUR }];
/** Per network. Mobile carriers put many people behind one address, so this is not very low. */
const OTP_SEND_IP_RULES: LimitRule[] = [
  { max: 15, windowMs: HOUR },
  { max: 60, windowMs: 24 * HOUR },
];
const OTP_VERIFY_IP_RULES: LimitRule[] = [{ max: 40, windowMs: 15 * MINUTE }];

/** Counts one use in the database. Returns 0 when allowed, otherwise the seconds to wait. */
async function takeOne(name: string, rule: LimitRule): Promise<number> {
  const now = Date.now();
  const slot = Math.floor(now / rule.windowMs);
  const endsAt = (slot + 1) * rule.windowMs;
  // Numbers, emails and addresses are kept only as a hash.
  const secret = process.env.OTP_SECRET || process.env.JWT_SECRET || "islah-limit";
  const _id = `${crypto.createHmac("sha256", secret).update(name).digest("hex").slice(0, 40)}:${rule.windowMs}:${slot}`;
  const add = () =>
    RateLimit.findOneAndUpdate(
      { _id },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(endsAt) } },
      { upsert: true, new: true, setDefaultsOnInsert: false }
    );
  // Two first requests at the same moment: one insert loses and then only adds.
  const record = await add().catch((e: any) => (e?.code === 11000 ? add() : Promise.reject(e)));
  return record!.count > rule.max ? Math.max(1, Math.ceil((endsAt - now) / 1000)) : 0;
}

/** Applies every rule to `name`. Returns 0 when allowed, otherwise the seconds to wait. */
export async function takeLimit(name: string, rules: LimitRule[]): Promise<number> {
  for (const rule of rules) {
    const wait = await takeOne(name, rule);
    if (wait) return wait;
  }
  return 0;
}

export function waitText(seconds: number): string {
  if (seconds < 90) return `${seconds} seconds`;
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return `${minutes} minutes`;
  const hours = Math.ceil(minutes / 60);
  return `${hours} hour${hours === 1 ? "" : "s"}`;
}

/** The visitor's address. One home or phone gets a whole IPv6 /64, so only that part counts. */
export function clientNetwork(req: Request): string {
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.ip || "unknown";
  if (!ip.includes(":") || ip.includes(".")) return ip.replace(/^::ffff:/i, "");
  const [head, tail] = ip.toLowerCase().split("::");
  const start = head ? head.split(":") : [];
  const end = tail ? tail.split(":") : [];
  const gap = tail === undefined ? [] : Array(Math.max(0, 8 - start.length - end.length)).fill("0");
  return [...start, ...gap, ...end].slice(0, 4).map((part) => part.replace(/^0+(?=.)/, "")).join(":");
}

function networkLimiter(name: string, rules: LimitRule[], what: string) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const wait = await takeLimit(`${name}:${clientNetwork(req)}`, rules);
      if (!wait) return next();
      res.setHeader("Retry-After", wait);
      res.status(429).json({
        success: false,
        message: `Too many ${what} from this network. Please try again in ${waitText(wait)}.`,
        retryAfterSeconds: wait,
      });
    } catch (error) {
      // Without the counter nothing is sent: an open door here would cost SMS money.
      console.error("Rate limit check failed:", error);
      res.status(503).json({ success: false, message: "Please try again in a minute." });
    }
  };
}

export const otpSendNetworkLimiter = networkLimiter("otp-send-ip", OTP_SEND_IP_RULES, "OTP requests");
export const otpVerifyNetworkLimiter = networkLimiter("otp-verify-ip", OTP_VERIFY_IP_RULES, "OTP attempts");
