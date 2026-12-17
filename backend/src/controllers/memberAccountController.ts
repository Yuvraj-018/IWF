import { Request, Response } from "express";
import { Member } from "../models/Member.js";
import { hashPassword, verifyPassword } from "../utils/authUtils.js";
import { MEMBER_SESSION_MINUTES, readMemberSession, signMemberSession } from "../utils/memberSession.js";
import { findMemberByIdentifier } from "./memberController.js";
import { invalidateCache } from "../middlewares/cache.js";
import { syncToCommunityDirectory } from "../services/directorySyncService.js";
import { logAudit } from "../services/auditService.js";

/**
 * Member account: sign in with membership ID (or mobile / email) and a password, set or change that
 * password, and update one's own contact details. The OTP sign-in stays as the way in for members
 * without a password and for a forgotten one (sign in by OTP, then set a new password).
 */

const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;
const WRONG = "Membership ID or password is incorrect. No password yet? Sign in with OTP and set one.";

/** At least 8 characters with a letter and a number. */
function passwordProblem(password: string): string | null {
  if (typeof password !== "string" || password.length < 8) return "Use at least 8 characters.";
  if (password.length > 128) return "Use at most 128 characters.";
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return "Use letters and at least one number.";
  return null;
}

export async function memberPasswordLogin(req: Request, res: Response): Promise<void> {
  try {
    const { identifier, password } = req.body || {};
    if (!identifier || !password) {
      res.status(400).json({ success: false, message: "Enter your membership ID and password." });
      return;
    }
    const found = await findMemberByIdentifier(String(identifier));
    const member = found
      ? await Member.findById(found._id).select("+passwordHash +failedLogins +loginLockedUntil")
      : null;
    if (!member || !member.passwordHash) {
      res.status(401).json({ success: false, message: WRONG });
      return;
    }
    if (member.loginLockedUntil && member.loginLockedUntil > new Date()) {
      res.status(429).json({
        success: false,
        message: `Too many wrong passwords. Try again after ${LOCK_MINUTES} minutes, or sign in with OTP.`,
      });
      return;
    }
    if (!verifyPassword(String(password), member.passwordHash)) {
      const failed = (member.failedLogins || 0) + 1;
      const lock = failed >= MAX_FAILED_LOGINS;
      await Member.updateOne(
        { _id: member._id },
        lock
          ? { $set: { failedLogins: 0, loginLockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) } }
          : { $set: { failedLogins: failed } }
      );
      res.status(401).json({ success: false, message: WRONG });
      return;
    }
    if (member.failedLogins || member.loginLockedUntil) {
      await Member.updateOne({ _id: member._id }, { $set: { failedLogins: 0 }, $unset: { loginLockedUntil: 1 } });
    }
    res.json({
      success: true,
      message: "Signed in",
      token: signMemberSession(member._id.toString(), member.memberNo, "password"),
      expiresInMinutes: MEMBER_SESSION_MINUTES,
      memberNo: member.memberNo,
    });
  } catch (error) {
    console.error("memberPasswordLogin error:", error);
    res.status(500).json({ success: false, message: "Sign-in failed. Please try again." });
  }
}

/**
 * Sets the member's password. After an OTP sign-in (which proves the registered mobile) no current
 * password is needed — that is also the "forgot password" route. After a password sign-in the
 * current password must be given.
 */
export async function setMemberPassword(req: Request, res: Response): Promise<void> {
  try {
    const session = readMemberSession(req);
    if (!session) {
      res.status(401).json({ success: false, message: "Your session has ended. Please sign in again." });
      return;
    }
    const { password, currentPassword } = req.body || {};
    const problem = passwordProblem(password);
    if (problem) {
      res.status(400).json({ success: false, message: problem });
      return;
    }
    const member = await Member.findById(session.memberId).select("+passwordHash");
    if (!member) {
      res.status(404).json({ success: false, message: "Membership not found." });
      return;
    }
    if (session.via === "password" && member.passwordHash) {
      if (!currentPassword || !verifyPassword(String(currentPassword), member.passwordHash)) {
        res.status(400).json({ success: false, message: "Your current password is not correct." });
        return;
      }
    }
    await Member.updateOne(
      { _id: member._id },
      { $set: { passwordHash: hashPassword(String(password)), passwordSetAt: new Date(), failedLogins: 0 }, $unset: { loginLockedUntil: 1 } }
    );
    res.json({ success: true, message: "Password saved. Next time you can sign in with your membership ID and this password." });
  } catch (error) {
    console.error("setMemberPassword error:", error);
    res.status(500).json({ success: false, message: "Could not save the password." });
  }
}

/** Contact details a member may change themselves. Name, mobile and email changes go through the office. */
const EDITABLE = ["fatherName", "address", "pincode", "district", "state"] as const;

export async function updateMyMemberProfile(req: Request, res: Response): Promise<void> {
  try {
    const session = readMemberSession(req);
    if (!session) {
      res.status(401).json({ success: false, message: "Your session has ended. Please sign in again." });
      return;
    }
    const body = req.body || {};
    const $set: Record<string, any> = {};
    for (const key of EDITABLE) {
      if (body[key] === undefined) continue;
      const value = String(body[key] ?? "").trim().slice(0, 300);
      if ((key === "district" || key === "state") && !value) {
        res.status(400).json({ success: false, message: `${key === "state" ? "State" : "District"} cannot be empty.` });
        return;
      }
      if (key === "pincode" && value && !/^\d{6}$/.test(value)) {
        res.status(400).json({ success: false, message: "PIN code must be 6 digits." });
        return;
      }
      $set[key] = value;
    }
    const current = await Member.findById(session.memberId);
    if (!current) {
      res.status(404).json({ success: false, message: "Membership not found." });
      return;
    }
    if (typeof body.isPublicConsent === "boolean") {
      // Same rule as the staff toggle: hiding keeps the display choice; showing again undoes "private".
      $set.isPublicConsent = body.isPublicConsent;
      if (body.isPublicConsent && (current.consentDisplay === "private" || current.consentDisplay === "no")) {
        $set.consentDisplay = "public";
      }
    }
    if (!Object.keys($set).length) {
      res.status(400).json({ success: false, message: "Nothing to update." });
      return;
    }
    const updated = await Member.findByIdAndUpdate(session.memberId, { $set }, { new: true });
    if (!updated) {
      res.status(404).json({ success: false, message: "Membership not found." });
      return;
    }
    // The members directory keeps its own card per member: bring it in line (visibility, place).
    const displayName = updated.consentDisplay === "anonymous" ? "Anonymous Supporter" : updated.name;
    await syncToCommunityDirectory({
      id: `dir-mem-${updated.memberNo}`,
      name: displayName,
      role: `${updated.category} Member`,
      type: "member",
      location: `${updated.district}, ${updated.state}`,
      avatar: updated.photoUrl || "",
      category: `${updated.category} Card`,
      bio: `ISLAH Community Member (${updated.category} Tier)`,
      isPublicConsent: updated.isPublicConsent !== false,
      memberNo: updated.memberNo,
      receiptNo: updated.receiptNo,
      certificateNo: updated.certificateNo,
      email: updated.email,
      phone: updated.phone,
    });
    invalidateCache("members");
    invalidateCache("settings");
    res.json({ success: true, message: "Your details are updated." });
  } catch (error) {
    console.error("updateMyMemberProfile error:", error);
    res.status(500).json({ success: false, message: "Could not update your details." });
  }
}

/**
 * Staff: removes a member's password (e.g. they lost access to it, or on request). The member then
 * signs in with OTP and can set a new one.
 */
export async function clearMemberPassword(req: Request, res: Response): Promise<void> {
  try {
    const id = String(req.params.id || "");
    const member = await Member.findOne(/^[a-f0-9]{24}$/i.test(id) ? { $or: [{ memberNo: id }, { _id: id }] } : { memberNo: id });
    if (!member) {
      res.status(404).json({ success: false, message: "Member not found" });
      return;
    }
    await Member.updateOne(
      { _id: member._id },
      { $unset: { passwordHash: 1, passwordSetAt: 1, loginLockedUntil: 1 }, $set: { failedLogins: 0 } }
    );
    await logAudit({
      req,
      action: "membership.member:edit",
      resourceType: "member",
      resourceId: member.memberNo,
      reason: "Member login password cleared by staff",
    });
    res.json({ success: true, message: `Password cleared for ${member.memberNo}. They can sign in with OTP and set a new one.` });
  } catch (error) {
    console.error("clearMemberPassword error:", error);
    res.status(500).json({ success: false, message: "Could not clear the password." });
  }
}

/** Whether the signed-in member has a password yet (so the portal can offer "Set password"). */
export async function myMemberAccount(req: Request, res: Response): Promise<void> {
  const session = readMemberSession(req);
  if (!session) {
    res.status(401).json({ success: false, message: "Please sign in." });
    return;
  }
  const member = await Member.findById(session.memberId).select("+passwordHash memberNo passwordSetAt");
  if (!member) {
    res.status(404).json({ success: false, message: "Membership not found." });
    return;
  }
  res.json({
    success: true,
    data: {
      memberNo: member.memberNo,
      hasPassword: Boolean(member.passwordHash),
      passwordSetAt: member.passwordSetAt || null,
      signedInWith: session.via,
    },
  });
}
