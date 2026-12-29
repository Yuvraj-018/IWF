import { Request, Response } from "express";
import { Member } from "../models/Member.js";
import { hashPassword, verifyPassword } from "../utils/authUtils.js";
import { MEMBER_SESSION_MINUTES, readMemberSession, signMemberSession } from "../utils/memberSession.js";
import { findMemberByIdentifier } from "./memberController.js";
import { invalidateCache } from "../middlewares/cache.js";
import {
  accountRecords,
  isOrganisationMember,
  renameAccount,
  setAccountVisibility,
  type Visibility,
} from "../services/accountService.js";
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

/** Details a member may change themselves, besides their name and visibility. Mobile and email need an OTP: see accountContactController. */
const EDITABLE = ["fatherName", "address", "pincode", "district", "state"] as const;
const VISIBILITIES: Visibility[] = ["public", "anonymous", "private"];

function nameProblem(name: string): string | null {
  if (name.length < 3) return "Enter your full name (at least 3 letters).";
  if (name.length > 60) return "Use at most 60 letters for your name.";
  if (!/^[\p{L}\p{M}][\p{L}\p{M} .'’-]*$/u.test(name)) return "Use only letters in your name.";
  return null;
}

/**
 * My Account: the signed-in person changes their name and how they appear on the website; a member also
 * their address. The name is one per person, so it changes on the membership and on every donation.
 */
export async function updateMyMemberProfile(req: Request, res: Response): Promise<void> {
  try {
    const records = await accountRecords(req);
    if (!records) {
      res.status(401).json({ success: false, message: "Your session has ended. Please sign in again." });
      return;
    }
    const { member } = records;
    const body = req.body || {};
    const $set: Record<string, any> = {};
    for (const key of EDITABLE) {
      if (!member || body[key] === undefined) continue;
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

    const name = typeof body.name === "string" ? body.name.replace(/\s+/g, " ").trim() : undefined;
    if (name !== undefined) {
      const problem = member && isOrganisationMember(member)
        ? "To change the organisation's name, please contact the office."
        : nameProblem(name);
      if (problem) {
        res.status(400).json({ success: false, message: problem });
        return;
      }
    }
    const visibility = VISIBILITIES.find((v) => v === body.visibility);
    if (!Object.keys($set).length && name === undefined && !visibility) {
      res.status(400).json({ success: false, message: "Nothing to update." });
      return;
    }

    if (member && Object.keys($set).length) await Member.updateOne({ _id: member._id }, { $set });
    if (name !== undefined) await renameAccount(records, name);
    if (visibility) await setAccountVisibility(records, visibility);

    invalidateCache("members");
    invalidateCache("community");
    if (name !== undefined || visibility) {
      const id = member?.memberNo || records.donations[0]?.receiptNo || records.applications[0]?.applicationId || null;
      await logAudit({
        actor: { id: id || "donor", name: name || member?.name || "Donor" },
        action: "account.self:edit",
        resourceType: member ? "member" : "donor",
        resourceId: id,
        after: { ...(name !== undefined ? { name } : {}), ...(visibility ? { visibility } : {}) },
        reason: "Changed by the person in My Account",
      });
    }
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
