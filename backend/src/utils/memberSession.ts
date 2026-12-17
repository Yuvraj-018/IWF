import type { Request } from "express";
import { signToken, verifyToken } from "./authUtils.js";

/** How long a member stays signed in to the status portal after entering their OTP. */
export const MEMBER_SESSION_MINUTES = 30;

/** Issued after a correct OTP; sent back by the portal in the X-Member-Token header. */
export function signMemberSession(memberId: string, memberNo: string, via: "otp" | "password" = "otp"): string {
  return signToken({ purpose: "member_session", memberId, memberNo, via }, MEMBER_SESSION_MINUTES / 60);
}

export function readMemberSession(
  req: Request
): { memberId: string; memberNo: string; via: "otp" | "password" } | null {
  const raw = req.headers["x-member-token"];
  const token = Array.isArray(raw) ? raw[0] : raw;
  if (!token) return null;
  const { valid, payload } = verifyToken(token);
  if (!valid || payload?.purpose !== "member_session" || !payload.memberId) return null;
  return {
    memberId: String(payload.memberId),
    memberNo: String(payload.memberNo || ""),
    via: payload.via === "password" ? "password" : "otp",
  };
}

/** Proof that a member confirmed a new mobile number by OTP; required to change it during renewal. */
export function signPhoneProof(memberId: string, phone: string): string {
  return signToken({ purpose: "phone_proof", memberId, phone }, MEMBER_SESSION_MINUTES / 60);
}

export function readPhoneProof(token: unknown): { memberId: string; phone: string } | null {
  if (typeof token !== "string" || !token) return null;
  const { valid, payload } = verifyToken(token);
  if (!valid || payload?.purpose !== "phone_proof" || !payload.memberId || !payload.phone) return null;
  return { memberId: String(payload.memberId), phone: String(payload.phone) };
}

/** Digits only, without a leading country code, for comparing mobile numbers. */
export function phoneDigits(phone: string | undefined): string {
  return String(phone || "").replace(/\D/g, "").slice(-10);
}
