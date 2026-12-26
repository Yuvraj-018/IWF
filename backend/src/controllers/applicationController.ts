import { Request, Response } from "express";
import { readPagination, paginationMeta } from "../utils/pagination.js";
import { escapeRegex } from "../utils/escapeRegex.js";
import { invalidateCache } from "../middlewares/cache.js";
import { applicationVisibility } from "../services/accountService.js";
import { Application } from "../models/Application.js";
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

    const trimmedName = typeof fullName === "string" ? fullName.trim() : "";
    const trimmedEmail = typeof email === "string" ? email.trim() : "";
    const trimmedPhone = typeof phone === "string" ? phone.trim().replace(/[\s-]/g, "") : "";

    if (!trimmedName || trimmedName.length < 2) {
      res.status(400).json({ success: false, message: "Valid full name (at least 2 characters) is required" });
      return;
    }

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

    let formattedAppId = await nextApplicationId(normalizedType);

    const appFormData = formData ? { ...formData } : {};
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
      "Applicant_Resume.pdf";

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
        fullName: trimmedName,
        email: trimmedEmail,
        phone: trimmedPhone,
        organization,
        selectedSectors,
        message,
        resumeFileName: extractedResumeName,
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

export async function listApplications(req: Request, res: Response): Promise<void> {
  try {
    const { type, status, archived, search } = req.query;
    const query: Record<string, any> = {};
    if (type) query.type = type;
    if (status) {
      // "Pending,Under Review" → either status
      const list = String(status).split(",").map((x) => x.trim()).filter(Boolean);
      query.status = list.length > 1 ? { $in: list } : list[0];
    } else if (archived === "true") query.status = "Archived";
    else if (archived === "false") query.status = { $ne: "Archived" };
    if (search && String(search).trim()) {
      const rx = { $regex: escapeRegex(String(search).trim()), $options: "i" };
      query.$or = [{ fullName: rx }, { email: rx }, { phone: rx }, { applicationId: rx }, { organization: rx }];
    }

    const paging = readPagination(req);
    if (!paging) {
      const applications = await Application.find(query).sort({ createdAt: -1 });
      res.json({ success: true, count: applications.length, data: applications });
      return;
    }

    const [applications, total] = await Promise.all([
      Application.find(query).sort({ createdAt: -1 }).skip(paging.skip).limit(paging.limit),
      Application.countDocuments(query),
    ]);
    res.json({ success: true, count: applications.length, data: applications, pagination: paginationMeta(paging, total) });
  } catch (error) {
    console.error("listApplications error:", error);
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

    const application = await Application.findByIdAndUpdate(
      id,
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

    // Approved volunteers and mentors are listed on the community page from their application.
    let listing = "";
    if (application.type === "volunteer" || application.type === "mentor") {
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
        fullName: application.fullName,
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

