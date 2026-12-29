import { Request, Response } from "express";
import { readPagination, paginationMeta } from "../utils/pagination.js";
import { Member, MemberCategory } from "../models/Member.js";
import { Verification } from "../models/Verification.js";
import {
  generateMemberNumber,
  generateReceiptNumber,
  getNextReceiptNumber,
  getNextMemberNumber,
} from "../utils/idGenerator.js";
import { calculateMembershipExpiry, calculateMembershipRenewalExpiry, istDay } from "../utils/dateUtils.js";
import { Donation } from "../models/Donation.js";
import { Application } from "../models/Application.js";
import { sendMembershipCardEmail } from "../services/emailService.js";
import { finishPaidMembership } from "../services/membershipPayment.js";
import { sendOtp, verifyOtp } from "../services/otpService.js";
import { OTP_PHONE_CHANGE_RULES, takeLimit, waitText } from "../services/sharedRateLimit.js";
import {
  existingMembershipMessage,
  findExistingMembership,
  isMembershipCurrent,
  membershipReceiptFor,
  recordRenewalVerification,
  renewalNotOpenMessage,
  renewalStart,
} from "../services/membershipRules.js";
import {
  MEMBER_SESSION_MINUTES,
  phoneDigits,
  readMemberSession,
  signMemberSession,
  signPhoneProof, readDonorSession, signDonorSession } from "../utils/memberSession.js";
import { invalidateCache } from "../middlewares/cache.js";
import {
  accountPhoto,
  accountRecords,
  accountVisibility,
  photoOnRecord,
  roleVisibilities,
  applicantAccount,
  donationPersonName,
  findAccount,
  isOrganisationMember,
  maskName,
  memberDocumentName,
  memberVisibility,
  ownsAccount,
  realEmail,
  realPhone,
  receiptContactOf,
  registrationName,
} from "../services/accountService.js";
import { addressLine } from "../services/donationReceiptPdf.js";
import { confirmContactChange, sendContactChangeOtp } from "./accountContactController.js";
import { projectMember, maskPhone, maskEmail } from "../utils/piiFilter.js";
import { holds, type RbacRequest } from "../middlewares/rbac.js";
import { getActor, logAudit } from "../services/auditService.js";
import { escapeRegex, maskPan } from "../utils/escapeRegex.js";
import { MEMBERSHIP_ANNUAL_FEES } from "../config/membership.js";
import { REGISTRATION_TITLE } from "../config/registrations.js";

// Current card prices come from config/membership.ts; legacy categories map onto their card.
const CATEGORY_FEE_MAP: Record<MemberCategory, number> = {
  Community: MEMBERSHIP_ANNUAL_FEES.Blue,
  Contributing: MEMBERSHIP_ANNUAL_FEES.Yellow,
  Patron: MEMBERSHIP_ANNUAL_FEES.Green,
  Blue: MEMBERSHIP_ANNUAL_FEES.Blue,
  Yellow: MEMBERSHIP_ANNUAL_FEES.Yellow,
  Green: MEMBERSHIP_ANNUAL_FEES.Green,
  Orange: MEMBERSHIP_ANNUAL_FEES.Orange,
};

const CATEGORY_CODE_MAP: Record<MemberCategory, string> = {
  Community: "CM",
  Contributing: "CT",
  Patron: "PT",
  Blue: "BL",
  Yellow: "YL",
  Green: "GR",
  Orange: "OR",
};

export async function registerMember(req: Request, res: Response): Promise<void> {
  try {
    const {
      name,
      fullName,
      fatherName,
      category,
      email,
      phone,
      mobile,
      countryCode,
      state,
      district,
      address,
      pincode,
      membershipPeriod,
      paymentMode,
      transactionId,
      paymentDate,
      consentDisplay,
      photoUrl,
      metadata,
    } = req.body;

    const memberName = (fullName || name || "").trim();
    const memberPhone = (mobile || phone || "").trim().replace(/[\s-]/g, "");
    const memberEmail = (email || "").trim().toLowerCase();

    if (!memberName || memberName.length < 2) {
      res.status(400).json({ success: false, message: "Valid full name is required" });
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!memberEmail || !emailRegex.test(memberEmail)) {
      res.status(400).json({ success: false, message: "Valid email address is required" });
      return;
    }

    const phoneRegex = /^[0-9+]{8,15}$/;
    if (!memberPhone || !phoneRegex.test(memberPhone)) {
      res.status(400).json({ success: false, message: "Valid 10-digit mobile number is required" });
      return;
    }

    if (!category || !state || !district) {
      res.status(400).json({ success: false, message: "Category, state, and district are mandatory" });
      return;
    }

    const catKey = category as MemberCategory;
    const baseFee = CATEGORY_FEE_MAP[catKey] || 2500;
    const periodMultiplier = Math.max(1, Math.min(10, Number(membershipPeriod) || 1));
    const annualFee = baseFee; // per year; total = annualFee × membershipPeriod
    const catCode = CATEGORY_CODE_MAP[catKey] || "MEM";

    const memberNo = await getNextMemberNumber(catCode);
    const receiptNo = await getNextReceiptNumber();
    const memberCertNo = `CERT-${memberNo}`;
    const isPublicConsent =
      consentDisplay === "public" ||
      consentDisplay === "yes" ||
      Boolean(req.body.isPublicConsent);

    const validFrom = new Date();
    const validTill = calculateMembershipExpiry(validFrom, periodMultiplier);

    // The photo the person already has comes first, as on the website form.
    const cardPhoto =
      (category !== "Orange" && (await photoOnRecord({ phone: memberPhone, email: memberEmail, name: memberName }))) || photoUrl;
    const member = new Member({
      memberNo,
      name: memberName,
      fatherName,
      category,
      annualFee,
      membershipPeriod: periodMultiplier,
      email: memberEmail,
      phone: memberPhone,
      countryCode: countryCode || "+91",
      state,
      district,
      address,
      pincode,
      paymentMode: paymentMode || "UPI",
      transactionId,
      paymentDate,
      consentDisplay: consentDisplay || "public",
      isPublicConsent,
      photoUrl: cardPhoto,
      issued: { name: memberName, photoUrl: cardPhoto },
      status: "Active",
      validFrom,
      validTill,
      receiptNo,
      lastPayment: { type: "New Membership", paidAt: validFrom, from: validFrom, years: periodMultiplier, amount: annualFee * periodMultiplier },
      certificateNo: memberCertNo,
      metadata: metadata || {},
    });

    await member.save();

    // Auto-create document verification for Membership Card
    await Verification.findOneAndUpdate(
      { documentNo: memberNo },
      {
        documentNo: memberNo,
        documentType: "membership_certificate",
        title: `Official Membership Certificate - ${category}`,
        issuedTo: memberName,
        issueDate: validFrom,
        validTill: validTill,
        status: "Verified",
        details: {
          memberNo,
          certificateNo: memberCertNo,
          category,
          district,
          state,
          receiptNo,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    // Auto-create secondary certificate verification record
    await Verification.findOneAndUpdate(
      { documentNo: memberCertNo },
      {
        documentNo: memberCertNo,
        documentType: "membership_certificate",
        title: `Official Membership Certificate - ${category}`,
        issuedTo: memberName,
        issueDate: validFrom,
        validTill: validTill,
        status: "Verified",
        details: {
          memberNo,
          certificateNo: memberCertNo,
          category,
          district,
          state,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    // Auto-create Receipt verification record
    await Verification.findOneAndUpdate(
      { documentNo: receiptNo },
      {
        documentNo: receiptNo,
        documentType: "donation_receipt",
        title: `Membership Fee Receipt - ${category}`,
        issuedTo: memberName,
        issueDate: validFrom,
        status: "Verified",
        details: {
          receiptNo,
          memberNo,
          amount: annualFee * periodMultiplier,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    // Dispatch welcome / membership card email
    if (member.email) {
      sendMembershipCardEmail(member.email, {
        name: member.name,
        memberNo: member.memberNo,
        category: member.category,
        validTill: member.validTill.toISOString().split("T")[0],
        annualFee: member.annualFee,
        receiptNo: member.receiptNo,
        language: member.metadata?.preferredLanguage,
      }).catch((e) => console.warn("Membership email failed:", e));
    }

    invalidateCache("members");
    invalidateCache("community");

    res.status(201).json({
      success: true,
      message: "Membership created successfully",
      member,
    });
  } catch (error) {
    console.error("registerMember error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
}

/** Finds a member by membership ID, registered mobile (last 10 digits) or email. */
export async function findMemberByIdentifier(identifier: string) {
  const clean = String(identifier || "").trim();
  if (!clean) return null;
  const digits = clean.replace(/\D/g, "");
  const or: any[] = [
    { memberNo: { $regex: new RegExp(`^${escapeRegex(clean)}$`, "i") } },
    { email: { $regex: new RegExp(`^${escapeRegex(clean)}$`, "i") } },
  ];
  // Only a value made of digits (with optional +, spaces, dashes) is treated as a mobile number.
  if (!clean.includes("@") && digits.length >= 10 && digits.length === clean.replace(/[\s+()-]/g, "").length) {
    or.push({ phone: { $regex: `${escapeRegex(digits.slice(-10))}$` } });
  }
  return Member.findOne({ $or: or }).sort({ validTill: -1 });
}

/**
 * A donor or applicant without membership, found by the mobile number or email they gave.
 * Returns the contact to send the OTP to (only the one they typed), or null.
 */
async function findDonorContact(identifier: string): Promise<{ phone?: string; email?: string; countryCode?: string } | null> {
  const clean = String(identifier || "").trim();
  if (!clean) return null;
  if (clean.includes("@")) {
    const email = clean.toLowerCase();
    const byEmail = { email: { $regex: new RegExp(`^${escapeRegex(email)}$`, "i") } };
    const found = (await Donation.exists(byEmail)) || (await Application.exists(byEmail));
    return found ? { email } : null;
  }
  const digits = clean.replace(/\D/g, "");
  if (digits.length < 10 || digits.length !== clean.replace(/[\s+()-]/g, "").length) return null;
  const phone = digits.slice(-10);
  const byPhone = { phone: { $regex: `${escapeRegex(phone)}$` } };
  const found = (await Donation.exists(byPhone)) || (await Application.exists(byPhone));
  return found ? { phone, countryCode: "+91" } : null;
}

const donorSubject = (c: { phone?: string; email?: string }) => (c.phone ? `phone:${c.phone}` : `email:${c.email}`);

/**
 * The status portal shows personal details, so it needs either a member session (issued after OTP)
 * or a signed-in staff account. Returns the member to show, or sends the error response.
 */
async function resolvePortalMember(req: Request, res: Response, identifier: string) {
  if ((req as any).adminUser) return { member: await findMemberByIdentifier(identifier), staff: true };
  const session = readMemberSession(req);
  if (!session) {
    const donor = readDonorSession(req);
    if (donor) return { member: null, staff: false, donor };
    res.status(401).json({
      success: false,
      code: "OTP_REQUIRED",
      message: "Please verify with the OTP sent to your registered mobile number.",
    });
    return null;
  }
  const member = await Member.findById(session.memberId);
  if (!member) {
    res.status(401).json({ success: false, code: "OTP_REQUIRED", message: "Your session has ended. Please verify again." });
    return null;
  }
  return { member, staff: false };
}

const maskMobile = (countryCode: string | undefined, phone: string | undefined) => {
  const d = String(phone || "").replace(/\D/g, "");
  if (d.length < 4) return "";
  return `${countryCode || "+91"} ${"•".repeat(Math.max(d.length - 4, 2))}${d.slice(-4)}`;
};

export async function checkMemberStatus(req: Request, res: Response): Promise<void> {
  try {
    const access = await resolvePortalMember(req, res, String(req.params.memberNo || ""));
    if (!access) return;
    const { member } = access;

    if (!member) {
      res.status(404).json({ success: false, message: "Membership ID or Phone not found" });
      return;
    }

    const now = new Date();
    const isExpired = member.validTill < now;
    const effectiveStatus = isExpired ? "Expired" : member.status;

    res.json({
      success: true,
      member: {
        id: member.memberNo,
        name: member.name,
        category: member.category,
        state: member.state,
        district: member.district,
        address: member.address || "",
        pincode: member.pincode || "",
        phone: member.phone,
        email: member.email,
        status: effectiveStatus,
        validFrom: istDay(member.validFrom),
        validTill: member.validTill.toISOString().split("T")[0],
        joined: istDay(member.validFrom),
        receiptNo: member.receiptNo,
        certificateNo: member.certificateNo || `CERT-${member.memberNo}`,
        consentDisplay: member.consentDisplay || "public",
        isPublicConsent: member.isPublicConsent !== false,
      },
    });
  } catch (error) {
    console.error("checkMemberStatus error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
}

/**
 * Unified Supporter & Member Profile Hub.
 * Members reach it with the session token issued after OTP; staff with their admin login.
 * Gathers complete membership, donation history, and verification tokens.
 */
export async function getMemberProfile(req: Request, res: Response): Promise<void> {
  try {
    const rawIdentifier = String(req.params.identifier || "");
    if (!rawIdentifier || !rawIdentifier.trim()) {
      res.status(400).json({ success: false, message: "Member ID, phone, or email is required" });
      return;
    }

    const clean = rawIdentifier.trim();
    const cleanDigits = clean.replace(/[\s+-]/g, "");

    // 1. The member comes from the OTP session; staff may look up anyone (also donors without membership).
    const access = await resolvePortalMember(req, res, clean);
    if (!access) return;
    const member =
      access.member ||
      (access.staff ? await Member.findOne({ receiptNo: { $regex: new RegExp(`^${escapeRegex(clean)}$`, "i") } }) : null);

    const donor = (access as { donor?: { phone: string; email: string } }).donor;
    const candidateEmail =
      member?.email || donor?.email || (access.staff && clean.includes("@") ? clean.toLowerCase() : "");
    const candidatePhone =
      phoneDigits(member?.phone) ||
      donor?.phone ||
      (access.staff && cleanDigits.length >= 8 ? cleanDigits.slice(-10) : "");

    // 2. Fetch all linked donations
    const donationFilters: any[] = [];
    if (candidateEmail) donationFilters.push({ email: candidateEmail });
    if (candidatePhone) donationFilters.push({ phone: { $regex: escapeRegex(candidatePhone) } });
    if (member?.receiptNo) donationFilters.push({ receiptNo: member.receiptNo });

    const donations = donationFilters.length > 0
      ? await Donation.find({ $or: donationFilters }).sort({ createdAt: -1 })
      : [];

    // 3. Fetch any applications (volunteer, career, etc.)
    const appFilters: any[] = [];
    if (candidateEmail) appFilters.push({ email: candidateEmail });
    if (candidatePhone) appFilters.push({ phone: { $regex: escapeRegex(candidatePhone) } });

    const applications = appFilters.length > 0
      ? await Application.find({ $or: appFilters }).sort({ createdAt: -1 })
      : [];

    if (!member && donations.length === 0 && applications.length === 0) {
      res.status(404).json({ success: false, message: "No membership or supporter record found for this identifier" });
      return;
    }

    const now = new Date();
    const isExpired = member ? member.validTill < now : false;
    const isoDay = (d: Date) => d.toISOString().split("T")[0];

    // 4. Certificates that can be checked on the public Verify page: the membership, one donor certificate
    // per successful donation, and approved registrations (volunteer, mentor, sponsor, partner).
    // Receipts are not certificates; they are listed with the donations.
    const verifications = [
      ...(member
        ? [
            {
              documentNo: member.memberNo,
              documentType: "membership_certificate",
              title: "Membership card",
              issuedTo: memberDocumentName(member),
              issueDate: istDay(member.validFrom),
              validTill: isoDay(member.validTill),
              status: isExpired ? "Expired" : member.status === "Active" ? "Verified" : member.status,
            },
          ]
        : []),
      ...applications
        .filter((a) => a.status === "Approved" && REGISTRATION_TITLE[a.type])
        .map((a) => ({
          documentNo: a.applicationId,
          documentType: "registration",
          title: REGISTRATION_TITLE[a.type],
          issuedTo: registrationName(a),
          issueDate: istDay(a.approvedAt || a.updatedAt),
          validTill: null,
          status: "Verified",
        })),
      ...donations
        .filter((d) => d.paymentStatus === "Success" && !["submitted", "rejected"].includes(d.approvalStatus || ""))
        .map((d) => ({
          documentNo: d.certificateNo || d.receiptNo.replace(/RCPT|REC/i, "CERT"),
          documentType: "programme_certificate",
          title: `Donor certificate - ${d.financialType || "General Donation"}`,
          issuedTo: d.donorName,
          issueDate: istDay(d.createdAt),
          validTill: null,
          status: "Verified",
        })),
    ];

    // Name and visibility the signed-in person may change themselves; an organisation's name only the office can.
    const own = access.staff ? null : await accountRecords(req);
    const accountName = own?.member?.name || own?.donations.map(donationPersonName).find(Boolean) || own?.applications[0]?.fullName;
    const account =
      own && accountName
        ? {
            name: accountName,
            visibility: accountVisibility(own),
            roles: roleVisibilities(own),
            photoUrl: accountPhoto(own),
            canRename: !(own.member && isOrganisationMember(own.member)),
            phone: realPhone(own.member?.phone || donor?.phone) || own.donations.concat(own.applications as any[]).map((r) => realPhone(r.phone)).find(Boolean) || "",
            email: realEmail(own.member?.email || donor?.email) || own.donations.concat(own.applications as any[]).map((r) => realEmail(r.email)).find(Boolean) || "",
          }
        : null;

    res.json({
      success: true,
      data: {
        account,
        member: member
          ? {
            id: member.memberNo,
            memberNo: member.memberNo,
            name: member.name,
            fatherName: member.fatherName,
            category: member.category,
            annualFee: member.annualFee,
            status: isExpired ? "Expired" : member.status,
            validFrom: istDay(member.validFrom),
            validTill: member.validTill.toISOString().split("T")[0],
            joined: istDay(member.validFrom),
            phone: member.phone,
            email: member.email,
            state: member.state,
            district: member.district,
            address: member.address || "",
            pincode: member.pincode || "",
            receiptNo: member.receiptNo,
            certificateNo: member.certificateNo || `CERT-${member.memberNo}`,
            /** As printed on the current card and fee receipt; a new name or photo appears on the next ones. */
            cardName: memberDocumentName(member),
            cardHasPhoto: Boolean(member.issued?.photoUrl),
            /** Latest membership payment, for the fee receipt. */
            receipt: await membershipReceiptFor(member),
            consentDisplay: member.consentDisplay || "public",
            isPublicConsent: member.isPublicConsent !== false,
            photoUrl: member.photoUrl,
            // Renewal and plan changes open only after the paid period ends (no mid-term changes).
            renewalOpen: !isMembershipCurrent(member),
            renewalMessage: isMembershipCurrent(member) ? renewalNotOpenMessage(member) : undefined,
          }
          : null,
        donations: donations.map((d) => ({
          receiptNo: d.receiptNo,
          donationNo: d.donationNo,
          donorType: d.donorType,
          // As printed on the receipt.
          ...receiptContactOf(d),
          countryCode: d.countryCode,
          address: d.address,
          receiptAddress: addressLine(d),
          city: d.city,
          state: d.state,
          frequency: d.frequency,
          // The appreciation letter exists only for a donation that was really received.
          certificateNo: d.paymentStatus === "Success" ? d.certificateNo || d.receiptNo.replace(/RCPT|REC/i, "CERT") : undefined,
          donorName: d.donorName,
          amount: d.amount,
          financialType: d.financialType,
          paymentMode: d.paymentMode,
          paymentStatus: d.paymentStatus,
          transactionId: d.transactionId,
          taxExemption: d.taxExemption,
          pan: maskPan(d.pan),
          createdAt: d.createdAt,
        })),
        verifications,
        applications: applications.map((a) => ({
          applicationId: a.applicationId || a._id.toString(),
          type: a.type,
          status: a.status,
          createdAt: a.createdAt,
        })),
        stats: {
          totalDonated: donations.reduce((sum, d) => sum + (d.paymentStatus === "Success" ? d.amount : 0), 0),
          donationsCount: donations.length,
          hasActiveMembership: Boolean(member && !isExpired),
        },
      },
    });
  } catch (error) {
    console.error("getMemberProfile error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
}

/**
 * List Members for Public Directory & Admin Ledger
 * - Unauthenticated: Sends Active members who agreed to public display, sorted by highest contribution first with masked phone numbers.
 * - Authenticated Admin: Returns complete member ledger with full contact details for CMS management.
 */
export async function listMembers(req: Request, res: Response): Promise<void> {
  try {
    const { category, state, status, search } = req.query;
    const query: Record<string, any> = {};
    // Staff see the whole register only with a right to it. Everyone else gets what the website shows.
    const user = (req as RbacRequest).adminUser;
    const isAdmin = holds(user, "membership.member:view") || holds(user, "community.directory:view");

    if (!isAdmin) {
      // Filter Active by default for public directory
      if (status) {
        query.status = status;
      } else {
        query.status = "Active";
        query.validTill = { $gte: new Date() };
      }
      // Protect member privacy: only show members who agreed to directory listing
      query.consentDisplay = { $nin: ["private", "no"] };
      query.$and = [{ $or: [{ consentDisplay: "anonymous" }, { isPublicConsent: { $ne: false } }] }];
    } else {
      // Admin filter
      if (status && status !== "All") query.status = status;
    }

    if (category && category !== "All") query.category = category;
    if (state && state !== "All") query.state = state;
    if (search) {
      const rx = { $regex: escapeRegex(String(search)), $options: "i" };
      query.$or = [{ name: rx }, { memberNo: rx }, { district: rx }];
    }

    // Sort by highest contribution / tier first, then by registration date
    const paging = readPagination(req, { defaultLimit: 20, maxLimit: 200 });
    const [members, total] = await Promise.all([
      paging
        ? Member.find(query).sort({ annualFee: -1, createdAt: -1 }).skip(paging.skip).limit(paging.limit)
        : Member.find(query).sort({ annualFee: -1, createdAt: -1 }).limit(isAdmin ? 500 : 200),
      paging ? Member.countDocuments(query) : Promise.resolve(0),
    ]);

    const canViewPii = isAdmin && (holds(user, "membership.member:view_pii") || holds(user, "community.directory:view_pii"));

    const safeMembers = members.map((m) => {
      if (!isAdmin && m.consentDisplay === "anonymous") {
        return { _id: undefined, name: "Anonymous Supporter", category: m.category, status: m.status, consentDisplay: "anonymous" };
      }
      return {
        _id: m._id,
        id: m.memberNo,
        memberNo: m.memberNo,
        name: m.name,
        category: m.category,
        district: m.district,
        state: m.state,
        status: m.status,
        annualFee: m.annualFee,
        validTill: m.validTill.toISOString().split("T")[0],
        joined: istDay(m.validFrom),
        phone: canViewPii ? m.phone : isAdmin ? maskPhone(m.phone) : undefined,
        email: canViewPii ? m.email : (isAdmin ? maskEmail(m.email) : undefined),
        consentDisplay: memberVisibility(m),
        isPublicConsent: memberVisibility(m) !== "private",
        // Staff only, with whether the member has set a password for My Account.
        ...(isAdmin ? { cardName: memberDocumentName(m), photoUrl: m.photoUrl, receiptNo: m.receiptNo, certificateNo: m.certificateNo, hasLoginPassword: Boolean(m.passwordSetAt) } : {}),
      };
    });

    res.json({
      success: true,
      count: safeMembers.length,
      data: safeMembers,
      ...(paging ? { pagination: paginationMeta(paging, total) } : {}),
    });
  } catch (error) {
    console.error("listMembers error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
}

/** Everything a member gave on the form and in My Account, for staff. Contact details need view_pii. */
export async function getMemberDetails(req: Request, res: Response): Promise<void> {
  try {
    const id = String(req.params.id);
    const member = await Member.findOne(
      /^[a-f0-9]{24}$/i.test(id) ? { $or: [{ memberNo: id }, { _id: id }] } : { memberNo: id }
    ).lean();
    if (!member) {
      res.status(404).json({ success: false, message: "Member not found" });
      return;
    }
    const m = projectMember(member, holds((req as any).adminUser, "membership.member:view_pii"));
    res.json({ success: true, data: { ...m, cardName: memberDocumentName(member as any), consentDisplay: memberVisibility(member as any) } });
  } catch (error) {
    console.error("getMemberDetails error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
}

/**
 * Toggle Member Public Directory Visibility (Admin Only)
 */
export async function toggleMemberVisibility(req: Request, res: Response): Promise<void> {
  try {
    const id = String(req.params.id);
    const member = await Member.findOne(
      /^[a-f0-9]{24}$/i.test(id) ? { $or: [{ memberNo: id }, { _id: id }] } : { memberNo: id }
    );

    if (!member) {
      res.status(404).json({ success: false, message: "Member not found" });
      return;
    }

    // Hiding remembers what the member had chosen, so showing them again restores "anonymous" too.
    const memberVisibilityBefore = memberVisibility(member);
    const hiding = memberVisibilityBefore !== "private";
    const before = member.metadata?.displayBeforeHidden;
    // "Private" chosen by the member is theirs to change; staff may only undo their own hiding.
    if (!hiding && !before && ["private", "no"].includes(String(member.consentDisplay || "").toLowerCase())) {
      res.status(409).json({
        success: false,
        message: "This member chose to stay private. They can change it themselves in My Account.",
      });
      return;
    }
    member.consentDisplay = hiding ? "private" : before === "anonymous" ? "anonymous" : "public";
    const nextConsent = !hiding;
    member.isPublicConsent = nextConsent;
    member.metadata = { ...(member.metadata || {}), displayBeforeHidden: hiding ? memberVisibilityBefore : undefined };
    member.markModified("metadata");
    await member.save();

    invalidateCache("members");
    invalidateCache("community");

    res.json({
      success: true,
      message: `Member visibility updated to ${{ public: "Public", anonymous: "Anonymous", private: "Hidden" }[memberVisibility(member)]}`,
      isPublicConsent: nextConsent,
      consentDisplay: memberVisibility(member),
    });
  } catch (error) {
    console.error("toggleMemberVisibility error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
}

/**
 * Membership form pre-check: { email, phone } → whether a membership already exists for them.
 * Only a yes/no and a message are returned — no member details.
 */
export async function checkExistingMembership(req: Request, res: Response): Promise<void> {
  try {
    const { email, phone } = req.body || {};
    const existing = await findExistingMembership(email, phone);
    if (!existing) {
      res.json({ success: true, exists: false });
      return;
    }
    res.json({
      success: true,
      exists: true,
      active: isMembershipCurrent(existing),
      message: existingMembershipMessage(existing),
    });
  } catch (error) {
    console.error("checkExistingMembership error:", error);
    res.status(500).json({ success: false, message: "Could not check membership right now." });
  }
}

/**
 * Donation, membership and (with form: "application") the volunteer, mentor, partner and sponsor forms: { phone, email } → whether this person already has an account, and
 * under which name. The name comes masked; only its signed-in owner gets it in full.
 */
export async function lookupAccount(req: Request, res: Response): Promise<void> {
  try {
    const { phone, email, form } = req.body || {};
    const { account, conflict } =
      form === "application" ? await applicantAccount({ phone, email }) : { account: await findAccount({ phone, email }), conflict: false };
    if (!account) {
      res.json({ success: true, known: false });
      return;
    }
    const owner = ownsAccount(req, account, { phone, email });
    res.json({
      success: true,
      known: true,
      owner,
      name: owner ? account.name : maskName(account.name),
      matchedBy: account.matchedBy,
      ...(conflict ? { conflict } : {}),
    });
  } catch (error) {
    console.error("lookupAccount error:", error);
    res.status(500).json({ success: false, message: "Could not check this number right now." });
  }
}

/**
 * Sends an OTP for the membership status portal.
 *   { identifier }                      membership ID, mobile or email → code to the member's registered mobile (and email)
 *   { purpose: "verify_phone", phone }   needs X-Member-Token → code to a new mobile the member wants to use
 *   { purpose: "change_contact", phone | email }   needs X-Member-Token → code to the new mobile or email
 */
export async function sendMemberOtp(req: Request, res: Response): Promise<void> {
  try {
    const { identifier, purpose, phone, countryCode } = req.body || {};

    if (purpose === "change_contact") return await sendContactChangeOtp(req, res);

    if (purpose === "verify_phone") {
      const session = readMemberSession(req);
      if (!session) {
        res.status(401).json({ success: false, code: "OTP_REQUIRED", message: "Please verify your membership first." });
        return;
      }
      const digits = phoneDigits(phone);
      if (digits.length !== 10) {
        res.status(400).json({ success: false, message: "Enter a valid 10-digit mobile number." });
        return;
      }
      const wait = await takeLimit(`otp-phone-change:${session.memberId}`, OTP_PHONE_CHANGE_RULES);
      if (wait) {
        res.status(429).json({
          success: false,
          message: `Too many codes requested. Please try again in ${waitText(wait)}.`,
          retryAfterSeconds: wait,
        });
        return;
      }
      const result = await sendOtp({
        purpose: "verify_phone",
        subject: `${session.memberId}:${digits}`,
        memberId: session.memberId,
        phone: digits,
        countryCode: countryCode || "+91",
      });
      res.status(result.status).json({ ...result, maskedPhone: maskMobile(countryCode, digits) });
      return;
    }

    if (!identifier || !String(identifier).trim()) {
      res.status(400).json({ success: false, message: "Enter your membership ID, mobile number or email." });
      return;
    }
    // Paid for a membership but the browser closed before it was made: make it now.
    await finishPaidMembership({ phone: identifier, email: identifier, memberNo: identifier });
    const member = await findMemberByIdentifier(String(identifier));
    if (!member) {
      // Not a member: a donor can still sign in with the mobile number or email they donated with.
      const donor = await findDonorContact(String(identifier));
      if (!donor) {
        res.status(404).json({
          success: false,
          message: "No membership, donation or application found for this mobile number or email. Please check and try again.",
        });
        return;
      }
      const result = await sendOtp({
        purpose: "donor_lookup",
        subject: donorSubject(donor),
        phone: donor.phone,
        countryCode: donor.countryCode,
        email: donor.email,
      });
      res.status(result.status).json({
        ...result,
        maskedPhone: donor.phone ? maskMobile(donor.countryCode, donor.phone) : undefined,
        maskedEmail: donor.email ? maskEmail(donor.email) : undefined,
      });
      return;
    }
    if (!member.phone && !member.email) {
      res.status(422).json({
        success: false,
        message: "This membership has no mobile number or email on record. Please contact ISLAH to update it.",
      });
      return;
    }

    const result = await sendOtp({
      purpose: "member_lookup",
      subject: member._id.toString(),
      memberId: member._id as any,
      phone: member.phone,
      countryCode: member.countryCode,
      email: member.email,
    });
    res.status(result.status).json({
      ...result,
      maskedPhone: maskMobile(member.countryCode, member.phone),
      maskedEmail: member.email ? maskEmail(member.email) : undefined,
    });
  } catch (error) {
    console.error("sendMemberOtp error:", error);
    res.status(500).json({ success: false, message: "Failed to send verification code" });
  }
}

/**
 * Checks the OTP.
 *   { identifier, code }                      → { token } member session for the status portal
 *   { purpose: "verify_phone", phone, code }  → { phoneProof } for changing the mobile at renewal
 *   { purpose: "change_contact", phone | email, code }  → saves the new mobile or email on the account
 */
export async function verifyMemberOtp(req: Request, res: Response): Promise<void> {
  try {
    const { identifier, code, purpose, phone } = req.body || {};
    if (!code) {
      res.status(400).json({ success: false, message: "Enter the 6-digit code." });
      return;
    }

    if (purpose === "change_contact") return await confirmContactChange(req, res);

    if (purpose === "verify_phone") {
      const session = readMemberSession(req);
      if (!session) {
        res.status(401).json({ success: false, code: "OTP_REQUIRED", message: "Please verify your membership first." });
        return;
      }
      const digits = phoneDigits(phone);
      const result = await verifyOtp("verify_phone", `${session.memberId}:${digits}`, String(code));
      if (!result.success) {
        res.status(400).json(result);
        return;
      }
      res.json({ success: true, message: "Mobile number verified", phoneProof: signPhoneProof(session.memberId, digits) });
      return;
    }

    if (!identifier) {
      res.status(400).json({ success: false, message: "Enter your membership ID, mobile number or email." });
      return;
    }
    const member = await findMemberByIdentifier(String(identifier));
    if (!member) {
      const donor = await findDonorContact(String(identifier));
      if (!donor) {
        res.status(404).json({ success: false, message: "No membership, donation or application found for this mobile number or email." });
        return;
      }
      const result = await verifyOtp("donor_lookup", donorSubject(donor), String(code));
      if (!result.success) {
        res.status(400).json(result);
        return;
      }
      res.json({
        success: true,
        message: "Verified",
        token: signDonorSession(donor),
        expiresInMinutes: MEMBER_SESSION_MINUTES,
        memberNo: "",
        donor: true,
      });
      return;
    }
    const result = await verifyOtp("member_lookup", member._id.toString(), String(code));
    if (!result.success) {
      res.status(400).json(result);
      return;
    }
    res.json({
      success: true,
      message: "Verified",
      token: signMemberSession(member._id.toString(), member.memberNo),
      expiresInMinutes: MEMBER_SESSION_MINUTES,
      memberNo: member.memberNo,
    });
  } catch (error) {
    console.error("verifyMemberOtp error:", error);
    res.status(500).json({ success: false, message: "OTP verification failed" });
  }
}

/**
 * Renew Membership
 */
export async function renewMember(req: Request, res: Response): Promise<void> {
  try {
    const {
      memberNo,
      membershipPeriod = 1,
      paymentMode = "UPI",
      transactionId,
      category,
      contactUpdates,
    } = req.body;

    if (!memberNo) {
      res.status(400).json({ success: false, message: "Member ID is required for renewal" });
      return;
    }

    const cleanMemberNo = String(memberNo).trim();
    const member = await Member.findOne({
      memberNo: { $regex: new RegExp(`^${escapeRegex(cleanMemberNo)}$`, "i") },
    });

    if (!member) {
      res.status(404).json({ success: false, message: "Member not found" });
      return;
    }

    const periodMultiplier = Number(membershipPeriod) >= 1 ? Number(membershipPeriod) : 1;
    const newValidTill = calculateMembershipRenewalExpiry(member.validTill, periodMultiplier);

    const renewalReceiptNo = await getNextReceiptNumber();

    const periodStart = renewalStart(member.validTill);

    member.validTill = newValidTill;
    member.status = "Active";
    member.receiptNo = renewalReceiptNo;
    member.paymentMode = paymentMode;
    if (transactionId) member.transactionId = transactionId;

    if (category && typeof category === "string") {
      member.category = category as any;
      member.annualFee = CATEGORY_FEE_MAP[member.category] || member.annualFee;
    }
    const totalFee = member.annualFee * periodMultiplier;
    member.membershipPeriod = periodMultiplier;
    member.lastPayment = { type: "Renewal", paidAt: new Date(), from: periodStart, years: periodMultiplier, amount: totalFee };

    if (contactUpdates && typeof contactUpdates === "object") {
      if (contactUpdates.name) member.name = String(contactUpdates.name).trim();
      if (contactUpdates.phone) member.phone = String(contactUpdates.phone).trim();
      if (contactUpdates.email) member.email = String(contactUpdates.email).trim().toLowerCase();
      if (contactUpdates.address) member.address = String(contactUpdates.address).trim();
      if (contactUpdates.district) member.district = String(contactUpdates.district).trim();
      if (contactUpdates.state) member.state = String(contactUpdates.state).trim();
      if (contactUpdates.pincode) member.pincode = String(contactUpdates.pincode).trim();
    }

    // New card, certificate and receipt: they carry the member's present name and photo.
    if (!member.photoUrl && member.category !== "Orange") member.photoUrl = (await photoOnRecord(member)) || undefined;
    member.issued = { name: member.name, photoUrl: member.photoUrl };
    await member.save();

    invalidateCache("community");

    // Update Verification Record
    await recordRenewalVerification(member, renewalReceiptNo, totalFee);

    // Send confirmation email
    if (member.email) {
      sendMembershipCardEmail(member.email, {
        name: member.name,
        memberNo: member.memberNo,
        category: member.category,
        validTill: newValidTill.toISOString().split("T")[0],
        annualFee: member.annualFee,
        receiptNo: renewalReceiptNo,
        language: member.metadata?.preferredLanguage,
      }).catch((e) => console.warn("Renewal email notification failed:", e));
    }

    invalidateCache("members");

    res.json({
      success: true,
      message: `Membership successfully renewed until ${newValidTill.toISOString().split("T")[0]}`,
      member: {
        id: member.memberNo,
        name: member.name,
        category: member.category,
        state: member.state,
        district: member.district,
        status: member.status,
        validTill: newValidTill.toISOString().split("T")[0],
        receiptNo: renewalReceiptNo,
      },
    });
  } catch (error) {
    console.error("renewMember error:", error);
    res.status(500).json({ success: false, message: "Internal server error during renewal" });
  }
}
