import { Request, Response } from "express";
import { readPagination, paginationMeta } from "../utils/pagination.js";
import { escapeRegex } from "../utils/escapeRegex.js";
import { invalidateCache } from "../middlewares/cache.js";
import {
  applicantAccount,
  applicationVisibility,
  isOrganisationApplication,
  maskName,
  ownsAccount,
  sameName,
} from "../services/accountService.js";
import { Application } from "../models/Application.js";
import { applicationFilter, applicationSummary, applicationsCsv, shownType, EXPORT_LIMIT } from "../services/applicationReport.js";
import { applicationTypes, mayHandle } from "../services/applicationAccess.js";
import { maskAnswers, maskEmail, maskPhone } from "../utils/piiFilter.js";
import { logAudit } from "../services/auditService.js";
import { formLanguage } from "../services/translationService.js";
import { holds, type RbacRequest } from "../middlewares/rbac.js";
import { istDay } from "../utils/dateUtils.js";
import {
  sendInboundApplicationAcknowledgementEmail,
  sendAdminInboundNotificationEmail,
  sendApplicationStatusUpdateEmail,
} from "../services/emailService.js";

/**
 * Next reference for a type, e.g. ISLAH-VOL-2026-0003, from the highest existing number this year.
 * (It used to be count + 1, which repeats an existing ID forever once any application is deleted,
 * so every later submission of that type failed with a duplicate-key error.)
 */
async function nextApplicationId(type: string): Promise<string> {
  const prefix = `ISLAH-${type.toUpperCase().slice(0, 3)}-${new Date().getFullYear()}-`;
  const last = await Application.findOne({ applicationId: { $regex: new RegExp(`^${escapeRegex(prefix)}[0-9]+$`) } })
    .sort({ applicationId: -1 })
    .select("applicationId")
    .lean();
  const lastNo = last ? parseInt(String(last.applicationId).slice(prefix.length), 10) || 0 : 0;
  return `${prefix}${String(lastNo + 1).padStart(4, "0")}`;
}

export async function submitApplication(req: Request, res: Response): Promise<void> {
  try {
    const {
      type,
      fullName,
      email,
      phone,
      countryCode,
      city,
      state,
      organization,
      selectedSectors,
      subclassifications,
      message,
      formData,
    } = req.body;

    const allowedTypes = ["volunteer", "mentor", "partner", "sponsor", "career"];
    const normalizedType = typeof type === "string" ? type.toLowerCase().trim() : "";

    if (!normalizedType || !allowedTypes.includes(normalizedType)) {
      res.status(400).json({
        success: false,
        message: `Invalid application type. Must be one of: ${allowedTypes.join(", ")}`,
      });
      return;
    }

    let trimmedName = typeof fullName === "string" ? fullName.trim() : "";
    const trimmedEmail = typeof email === "string" ? email.trim() : "";
    const trimmedPhone = typeof phone === "string" ? phone.trim().replace(/[\s-]/g, "") : "";

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!trimmedEmail || !emailRegex.test(trimmedEmail)) {
      res.status(400).json({ success: false, message: "Please provide a valid email address" });
      return;
    }

    const phoneRegex = /^[0-9+]{8,15}$/;
    if (!trimmedPhone || !phoneRegex.test(trimmedPhone)) {
      res.status(400).json({ success: false, message: "Please provide a valid contact phone number" });
      return;
    }

    const appFormData = formData ? { ...formData } : {};
    delete appFormData.accountContact;

    // One mobile number and one email belong to one person. A form with someone's contact and another name
    // is refused, unless the applicant confirms that they are that person: then it is saved under that name.
    // Job applications and organisations are left out: a contact person may apply for several of them.
    // The greeting never carries a name the applicant did not type and may not know.
    let greeting = trimmedName;
    if (normalizedType !== "career" && !isOrganisationApplication({ type: normalizedType as any, formData: appFormData, organization })) {
      const contact = { phone: trimmedPhone, email: trimmedEmail };
      const { account, conflict, otherContactNew } = await applicantAccount(contact);
      if (conflict) {
        res.status(409).json({
          success: false,
          code: "CONTACT_CONFLICT",
          message: "This mobile number and this email belong to two different people in our records. Please enter your own mobile number and your own email.",
        });
        return;
      }
      if (account) {
        const known = sameName(trimmedName, account.name) || ownsAccount(req, account, contact);
        if (!known && req.body.confirmAccountName !== true) {
          const what = account.matchedBy === "phone" ? "mobile number" : "email";
          res.status(409).json({
            success: false,
            code: "NAME_MISMATCH",
            matchedBy: account.matchedBy,
            name: maskName(account.name),
            message: `This ${what} is already registered with us under the name ${maskName(account.name)}. Please confirm that name, or enter your own ${what}.`,
          });
          return;
        }
        if (!known && otherContactNew) {
          appFormData.accountContact = account.matchedBy;
          if (account.matchedBy === "phone") greeting = "Applicant";
        } else {
          greeting = account.name;
        }
        trimmedName = account.name;
        if ("fullName" in appFormData) appFormData.fullName = account.name;
      }
    }
    if (trimmedName.length < 2 || trimmedName.includes("•")) {
      res.status(400).json({ success: false, message: "Valid full name (at least 2 characters) is required" });
      return;
    }

    let formattedAppId = await nextApplicationId(normalizedType);

    const extractedResumeUrl =
      req.body.resumeUrl ||
      appFormData.resume?.url ||
      appFormData.cvFileUrl ||
      appFormData.documents?.resume?.url ||
      "";
    const extractedResumeName =
      appFormData.cvFileName ||
      appFormData.resume?.name ||
      appFormData.documents?.resume?.name ||
      (extractedResumeUrl ? "Applicant_Resume.pdf" : "");
    const fileNames = Object.values(appFormData.documents || {}).map((d: any) => d?.name).filter(Boolean).join(", ");

    if (extractedResumeUrl && !appFormData.cvFileUrl) {
      appFormData.cvFileUrl = extractedResumeUrl;
    }
    if (extractedResumeName && !appFormData.cvFileName) {
      appFormData.cvFileName = extractedResumeName;
    }

    const applicationFields = {
      type: normalizedType as any,
      fullName: trimmedName,
      email: trimmedEmail.toLowerCase(),
      phone: trimmedPhone,
      countryCode: countryCode || "+91",
      city,
      state,
      organization,
      selectedSectors: selectedSectors || [],
      subclassifications: subclassifications || [],
      resumeUrl: extractedResumeUrl || undefined,
      message,
      formData: appFormData,
      preferredLanguage: formLanguage(req.body.preferredLanguage),
    };

    // Two people submitting at the same moment can draw the same number: retry with the next one.
    let application = new Application({ applicationId: formattedAppId, ...applicationFields });
    for (let attempt = 0; ; attempt++) {
      try {
        await application.save();
        break;
      } catch (err: any) {
        if (err?.code !== 11000 || attempt >= 4) throw err;
        formattedAppId = await nextApplicationId(normalizedType);
        application = new Application({ applicationId: formattedAppId, ...applicationFields });
      }
    }

    // ── Dispatch Applicant Acknowledgement & Admin Alert (Async, Non-blocking) ──
    if (trimmedEmail) {
      sendInboundApplicationAcknowledgementEmail(trimmedEmail, {
        applicationId: formattedAppId,
        type: normalizedType,
        fullName: greeting,
        email: trimmedEmail,
        phone: trimmedPhone,
        organization,
        selectedSectors,
        message,
        resumeFileName: fileNames || extractedResumeName,
        language: application.preferredLanguage,
      }).catch((e) => console.warn("Application email dispatch failed:", e));

      sendAdminInboundNotificationEmail(`New ${normalizedType.toUpperCase()} Application: ${trimmedName}`, {
        department: application.type,
        category:
          normalizedType === "career" ? "Career" : ["partner", "sponsor"].includes(normalizedType) ? "CSR / Partner" : "Volunteer",
        title: `Inbound Submission: ${formattedAppId}`,
        items: [
          { label: "Applicant Name", value: trimmedName },
          { label: "Category", value: normalizedType.toUpperCase() },
          { label: "Email", value: trimmedEmail },
          { label: "Phone", value: `${countryCode || "+91"} ${trimmedPhone}` },
          ...(organization ? [{ label: "Organization", value: organization }] : []),
          { label: "Reference ID", value: formattedAppId },
        ],
      }).catch((e) => console.warn("Admin application alert failed:", e));
    }

    res.status(201).json({
      success: true,
      message: `Your ${type} application has been submitted successfully. Our team will review and get in touch with you.`,
      applicationId: formattedAppId,
      id: application._id,
    });
  } catch (error) {
    console.error("submitApplication error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
}

/** Without the contact permission for its type, phone, email, address and documents of an application are masked. */
function forStaff(user: RbacRequest["adminUser"], doc: any): any {
  const a = doc.toObject ? doc.toObject() : doc;
  if (mayHandle(user, "contact", a.type)) return a;
  const { englishTranslation: _hidden, resumeUrl: _file, ...rest } = a;
  return { ...rest, email: maskEmail(a.email), phone: maskPhone(a.phone), formData: maskAnswers(a.formData) };
}

export async function listApplications(req: Request, res: Response): Promise<void> {
  try {
    const query = applicationFilter(req);

    const paging = readPagination(req);
    if (!paging) {
      const applications = await Application.find(query).sort({ createdAt: -1 });
      res.json({ success: true, count: applications.length, data: applications.map((a) => forStaff((req as RbacRequest).adminUser, a)) });
      return;
    }

    const [applications, total] = await Promise.all([
      Application.find(query).sort({ createdAt: -1 }).skip(paging.skip).limit(paging.limit),
      Application.countDocuments(query),
    ]);
    res.json({ success: true, count: applications.length, data: applications.map((a) => forStaff((req as RbacRequest).adminUser, a)), pagination: paginationMeta(paging, total) });
  } catch (error) {
    console.error("listApplications error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
}

/** Counts by status and position for the chosen filters, with the values the filter lists offer. */
export async function getApplicationSummary(req: Request, res: Response): Promise<void> {
  try {
    res.json({ success: true, data: await applicationSummary(req) });
  } catch (error) {
    console.error("getApplicationSummary error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
}

/** Every application that matches the filters, as a spreadsheet file (opens in Excel). */
export async function exportApplications(req: RbacRequest, res: Response): Promise<void> {
  try {
    const query = applicationFilter(req);
    const rows = await Application.find(query).sort({ createdAt: -1 }).limit(EXPORT_LIMIT + 1).lean();
    if (rows.length > EXPORT_LIMIT) {
      res.status(400).json({
        success: false,
        message: `More than ${EXPORT_LIMIT} applications match. Choose a shorter period and download it in parts.`,
      });
      return;
    }
    const csv = applicationsCsv(rows.map((r) => forStaff(req.adminUser, r)), { showIdentity: holds(req.adminUser, "membership.application:view_pii") });
    await logAudit({ req, action: "application.export", resourceType: "application", after: { filters: req.query, rows: rows.length } });
    const kind = (shownType(req) || "all").replace(/[^a-z]/gi, "");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="applications-${kind}-${istDay(new Date())}.csv"`);
    res.send(csv);
  } catch (error) {
    console.error("exportApplications error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
}

export async function updateApplicationStatus(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const { status, reviewNotes } = req.body;

    const validStatuses = [
      "Pending",
      "Under Review",
      "Shortlisted",
      "Approved",
      "Contacted",
      "Rejected",
      "Archived",
    ];

    if (!status || !validStatuses.includes(status)) {
      res.status(400).json({
        success: false,
        message: `Invalid status. Must be one of: ${validStatuses.join(", ")}`,
      });
      return;
    }

    const application = await Application.findOneAndUpdate(
      // Each person decides only on the kinds of application they handle.
      { _id: id, type: { $in: applicationTypes((req as RbacRequest).adminUser, "review") } },
      {
        status,
        ...(status === "Approved" ? { approvedAt: new Date() } : {}),
        ...(reviewNotes ? { "formData.reviewNotes": reviewNotes } : {}),
      },
      { returnDocument: 'after' }
    );

    if (!application) {
      res.status(404).json({ success: false, message: "Application not found" });
      return;
    }

    // Approved volunteers, mentors, partners and sponsors are listed on the community page from their application.
    let listing = "";
    if (application.type !== "career") {
      invalidateCache("community");
      if (status === "Approved") {
        listing =
          application.formData?.ageGroup === "Under 18"
            ? " Not listed on the website because the applicant is under 18."
            : {
                public: " Now listed on the community page.",
                anonymous: " Counted on the community page without a name, as the applicant chose.",
                private: " Not listed on the website: the applicant did not choose to show their name.",
              }[applicationVisibility(application)];
      }
    }

    // ── Dispatch Status Update Email to Applicant (Skip if Archived) ──
    if (status !== "Archived" && application.email) {
      sendApplicationStatusUpdateEmail(application.email, {
        applicationId: application.applicationId || application._id.toString(),
        type: application.type,
        // The applicant gave this email with someone else's mobile number: the name is not told to it.
        fullName: application.formData?.accountContact === "phone" ? "Applicant" : application.fullName,
        newStatus: status,
        reviewNotes: reviewNotes || (application.formData as any)?.reviewNotes,
      }).catch((e) => console.warn("Application status update email failed:", e));
    }

    res.json({
      success: true,
      message: `Application status updated to ${status}.${listing}`,
      application,
    });
  } catch (error) {
    console.error("updateApplicationStatus error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
}

