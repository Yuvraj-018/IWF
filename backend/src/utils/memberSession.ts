import type { Request } from "express";
import { signToken, verifyToken } from "./authUtils.js";

/** How long a member stays signed in on their device after an OTP or password sign-in (30 days). */
export const MEMBER_SESSION_MINUTES = 30 * 24 * 60;

/** How long a confirmed new mobile number may be used to update a renewal. */
const PHONE_PROOF_MINUTES = 30;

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

/**
 * Donor without membership, signed in by OTP on the mobile number or email they donated with.
 * Same 30-day lifetime and header as the member session; it only unlocks donations made with that contact.
 */
export function signDonorSession(contact: { phone?: string; email?: string }): string {
  return signToken(
    { purpose: "donor_session", phone: contact.phone || "", email: contact.email || "" },
    MEMBER_SESSION_MINUTES / 60
  );
}

export function readDonorSession(req: Request): { phone: string; email: string } | null {
  const raw = req.headers["x-member-token"];
  const token = Array.isArray(raw) ? raw[0] : raw;
  if (!token) return null;
  const { valid, payload } = verifyToken(token);
  if (!valid || payload?.purpose !== "donor_session" || (!payload.phone && !payload.email)) return null;
  return { phone: String(payload.phone || ""), email: String(payload.email || "") };
}

/** Proof that a member confirmed a new mobile number by OTP; required to change it during renewal. */
export function signPhoneProof(memberId: string, phone: string): string {
  return signToken({ purpose: "phone_proof", memberId, phone }, PHONE_PROOF_MINUTES / 60);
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
