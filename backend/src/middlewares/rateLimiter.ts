import type { Request, Response, NextFunction } from "express";

interface RateLimitOptions {
  windowMs: number;
  max: number;
  message?: string;
  keyGenerator?: (req: Request) => string;
}

interface RateLimitRecord {
  timestamps: number[];
}

/**
 * High-performance, zero-dependency sliding window rate limiter
 */
export function createRateLimiter(options: RateLimitOptions) {
  const store = new Map<string, RateLimitRecord>();

  // Periodically clean up expired entries
  setInterval(() => {
    const now = Date.now();
    for (const [key, record] of store.entries()) {
      record.timestamps = record.timestamps.filter((t) => now - t < options.windowMs);
      if (record.timestamps.length === 0) {
        store.delete(key);
      }
    }
  }, 5 * 60 * 1000).unref();

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const key = options.keyGenerator
      ? options.keyGenerator(req)
      : (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() ||
        req.ip ||
        req.socket.remoteAddress ||
        "unknown_client";

    const record = store.get(key) || { timestamps: [] };
    record.timestamps = record.timestamps.filter((t) => now - t < options.windowMs);

    if (record.timestamps.length >= options.max) {
      const oldest = record.timestamps[0];
      const resetTime = Math.ceil((oldest + options.windowMs - now) / 1000);
      res.setHeader("Retry-After", resetTime);
      res.setHeader("X-RateLimit-Limit", options.max);
      res.setHeader("X-RateLimit-Remaining", 0);
      res.status(429).json({
        success: false,
        message: options.message || "Too many requests. Please try again later.",
        retryAfterSeconds: resetTime,
      });
      return;
    }

    record.timestamps.push(now);
    store.set(key, record);

    res.setHeader("X-RateLimit-Limit", options.max);
    res.setHeader("X-RateLimit-Remaining", Math.max(0, options.max - record.timestamps.length));
    next();
  };
}

// OTP limits are in services/sharedRateLimit.ts: they are kept in the database.

/**
 * 2. Form Submissions Limiter (Contact, Applications, Donations):
 * Max 10 submissions per 15 minutes per IP. Many people share one IP (college / office / mobile
 * carrier NAT), and one retry after a failed attempt must not lock a person out.
 */
export const memberLoginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: "Too many sign-in attempts. Please wait 15 minutes, or sign in with an OTP instead.",
  keyGenerator: (req) => {
    const identifier = String(req.body?.identifier || "").trim().toLowerCase();
    const ip = (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() || req.ip || "unknown";
    return identifier ? `mlogin_${identifier}` : `mlogin_ip_${ip}`;
  },
});

export const formSubmissionLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: "Too many form submissions from this network. Please try again after 15 minutes.",
});

/**
 * 2b. Public file uploads (photos / CVs / documents attached to forms):
 * Kept separate from form submissions: one application can carry 3–6 files, and counting them
 * against the submission limit blocked people before they could press Submit.
 */
export const uploadRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 40,
  message: "Too many file uploads from this network. Please try again after 15 minutes.",
});

/**
 * 2c. "Do I already have a membership?" check in the membership form. Limited so it cannot be
 * used to test long lists of emails or numbers.
 */
export const membershipCheckLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 15,
  message: "Too many checks from this network. Please try again in a few minutes.",
});

/** 2d. Name lookup in the forms: limited so it cannot be used to walk through mobile numbers. */
export const accountLookupLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 20,
  message: "Too many checks from this network. Please try again in a few minutes.",
});

/**
 * 3. Payment Order Creation Limiter:
 * Max 10 order initializations per 10 minutes per IP to prevent payment card testing.
 */
export const orderRateLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 10,
  message: "Too many checkout attempts initiated. Please wait a few minutes before trying again.",
});

const addressOf = (req: Request) =>
  (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() || req.ip || req.socket.remoteAddress || "unknown_client";

/**
 * 3b. Public pages' data: a mobile network puts many visitors behind one address, and each page asks for
 * several things, so what is answered from memory has a limit no real crowd behind one address reaches.
 */
const publicReadLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 3000,
  message: "Too many requests. Please slow down.",
});

/** 3c. Public data that is not in memory and has to be read from the database: 300 a minute per address. */
export const cacheMissLimiter = (() => {
  const MAX = 300;
  let minute = 0;
  let counts = new Map<string, number>();
  return {
    allows(req: Request): boolean {
      const now = Math.floor(Date.now() / 60_000);
      if (now !== minute) {
        minute = now;
        counts = new Map();
      }
      const count = (counts.get(addressOf(req)) || 0) + 1;
      counts.set(addressOf(req), count);
      return count <= MAX;
    },
    refuse(_req: Request, res: Response): void {
      const wait = 60 - (Math.floor(Date.now() / 1000) % 60);
      res.setHeader("Retry-After", wait);
      res.status(429).json({ success: false, message: "Too many requests. Please slow down.", retryAfterSeconds: wait });
    },
  };
})();

/** The website's own data, all of it answered through cacheResponse. */
const PUBLIC_READ = /^\/(?:(?:settings|translations|careers|media|news|patients|publications|stories)(?:\/[^/]+)?|community\/directory|members|public\/programmes)\/?$/;

/**
 * 4. Global API Limiter:
 * Max 150 requests per minute per IP for general endpoints; reading the public pages' data has its own limit.
 */
const generalLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 150,
  message: "Too many requests. Please slow down.",
});

export function apiGlobalLimiter(req: Request, res: Response, next: NextFunction): void {
  const publicRead = req.method === "GET" && !req.headers.authorization && !req.query.token && PUBLIC_READ.test(req.path);
  (publicRead ? publicReadLimiter : generalLimiter)(req, res, next);
}
