import { Request, Response } from "express";
import { getOrgProfile } from "../services/orgProfile.js";
import { Verification } from "../models/Verification.js";
import { Donation, type IDonation } from "../models/Donation.js";
import { Member } from "../models/Member.js";
import { Application } from "../models/Application.js";
import { REGISTRATION_TITLE } from "../config/registrations.js";
import { donationVisibility, maskName, memberDocumentName, registrationName } from "../services/accountService.js";
import { escapeRegex, maskPan } from "../utils/escapeRegex.js";
import { istDay } from "../utils/dateUtils.js";

/** Receipt numbers can be guessed, so a donor who did not choose to be named is shown as "A••••• K•••". */
const donorNameFor = (donation: Pick<IDonation, "donorName" | "isPublicConsent" | "metadata">, name = donation.donorName) =>
  donationVisibility(donation) === "public" ? name : maskName(name);

type StatutoryDoc = { type: string; title: string; issuedTo: string; issueDate?: string; details: any };

/** Registration numbers that can be verified, built from the CMS organisation profile. */
async function statutoryDocs(): Promise<Record<string, StatutoryDoc>> {
  const org = await getOrgProfile();
  const docs: Array<[string, StatutoryDoc]> = [
    [org.regNo, { type: "institutional_document", title: "Indian Trust Act Registration Certificate", issuedTo: org.name, issueDate: org.regDate, details: { regNo: org.regNo, date: org.regDate, authority: org.regAuthority } }],
    [org.pan, { type: "institutional_document", title: "Permanent Account Number (PAN)", issuedTo: org.name, details: { pan: org.pan, category: "Trust", jurisdiction: "Income Tax Department" } }],
    [org.reg12AB, { type: "institutional_document", title: "Income Tax Section 12A / 12AB Registration Order", issuedTo: org.name, issueDate: org.reg12ABFrom, details: { orderNo: org.reg12AB, section: `${org.reg12ABSection}, Income-tax Act, 2025`, validFrom: org.reg12ABFrom } }],
    [org.approval80G, { type: "institutional_document", title: "Income Tax Section 80G Approval Certificate", issuedTo: org.name, issueDate: org.approval80GFrom, details: { orderNo: org.approval80G, section: `${org.approval80GSection}, Income-tax Act, 2025`, validFrom: org.approval80GFrom } }],
    [org.csr1, { type: "institutional_document", title: "Ministry of Corporate Affairs CSR-1 Registration", issuedTo: org.name, details: { csrNo: org.csr1, ministry: "Ministry of Corporate Affairs, Govt. of India" } }],
    [org.darpan, { type: "institutional_document", title: "NITI Aayog NGO Darpan Registration", issuedTo: org.name, details: { darpanId: org.darpan, portal: "NGO Darpan, Govt. of India" } }],
  ];
  return Object.fromEntries(docs.filter(([k]) => k && k.trim()));
}

export async function verifyDocument(req: Request, res: Response): Promise<void> {
  try {
    const rawNo = req.params.documentNo;
    const documentNo = Array.isArray(rawNo) ? rawNo[0] : rawNo;

    if (!documentNo || !documentNo.trim()) {
      res.status(400).json({ success: false, message: "Document number is required" });
      return;
    }

    const cleanNo = documentNo.trim();
    const cleanUpper = cleanNo.toUpperCase();

    // 1. Direct match in Verification collection
    const doc = await Verification.findOne({
      documentNo: { $regex: new RegExp(`^${escapeRegex(cleanNo)}$`, "i") },
    });

    if (doc) {
      const expired = Boolean(doc.validTill && doc.validTill.getTime() < Date.now());
      const status = expired && doc.status === "Verified" ? "Expired" : doc.status;
      const details: Record<string, any> = { ...(doc.details || {}) };
      if (details.pan) details.pan = maskPan(details.pan);
      delete details.email;
      delete details.phone;
      const donation =
        details.receiptNo && !details.memberNo
          ? await Donation.findOne({ receiptNo: details.receiptNo }).select("donorName isPublicConsent metadata.recognition")
          : null;
      res.json({
        success: true,
        verified: status === "Verified",
        data: {
          documentNo: doc.documentNo,
          documentType: doc.documentType,
          title: doc.title,
          issuedTo: donation ? donorNameFor(donation, doc.issuedTo) : doc.issuedTo,
          issuer: doc.issuer,
          issueDate: istDay(doc.issueDate),
          validTill: doc.validTill ? doc.validTill.toISOString().split("T")[0] : null,
          status,
          details,
        },
      });
      return;
    }

    // 2. Check Donations collection by receiptNo, certificateNo, or transaction ID
    // Donations recorded by the payment gateway or by staff have no stored certificate number: CERT-… is
    // their receipt number with another prefix.
    const certRest = /^CERT-(\d{4}-\d+)$/i.exec(cleanNo)?.[1];
    const donation = await Donation.findOne({
      approvalStatus: { $nin: ["submitted", "rejected"] },
      $or: [
        ...(certRest ? [{ receiptNo: { $in: [`REC-${certRest}`, `RCPT-${certRest}`] } }] : []),
        { receiptNo: { $regex: new RegExp(`^${escapeRegex(cleanNo)}$`, "i") } },
        { certificateNo: { $regex: new RegExp(`^${escapeRegex(cleanNo)}$`, "i") } },
        { transactionId: cleanNo },
      ],
    });

    const isCertQuery = Boolean(
      cleanUpper.startsWith("CERT") ||
      (donation?.certificateNo && donation.certificateNo.toLowerCase() === cleanNo.toLowerCase())
    );
    // An appreciation letter exists only once the donation was received (a refunded one shows as refunded).
    if (donation && !(isCertQuery && ["Pending", "Failed"].includes(donation.paymentStatus))) {

      res.json({
        success: true,
        verified: donation.paymentStatus === "Success",
        data: {
          documentNo: isCertQuery ? (donation.certificateNo || cleanUpper) : donation.receiptNo,
          documentType: isCertQuery ? "programme_certificate" : "donation_receipt",
          title: isCertQuery
            ? `Donor Appreciation Certificate - ${donation.financialType || "General"}`
            : `${donation.taxExemption ? "Donation Receipt (Tax Documentation Requested)" : "Donation Receipt"} - ₹${donation.amount}`,
          issuedTo: donorNameFor(donation),
          issuer: "Islah Welfare Foundation (ISLAH)",
          issueDate: istDay(donation.createdAt),
          validTill: null,
          status: donation.paymentStatus === "Success" ? "Verified" : donation.paymentStatus,
          details: {
            amount: donation.amount,
            cause: donation.financialType,
            paymentMode: donation.paymentMode,
            pan: maskPan(donation.pan) || "N/A",
            transactionId: donation.transactionId || "N/A",
            receiptNo: donation.receiptNo,
            certificateNo: donation.certificateNo || "N/A",
          },
        },
      });
      return;
    }

    // 3. Check Members collection by memberNo
    const member = await Member.findOne({
      memberNo: { $regex: new RegExp(`^${escapeRegex(cleanNo.replace(/^CERT-(?=ISLAH)/i, ""))}$`, "i") },
    });

    if (member) {
      const expired = member.validTill.getTime() < Date.now();
      res.json({
        success: true,
        verified: !expired && member.status === "Active",
        data: {
          documentNo: member.memberNo,
          documentType: "membership_certificate",
          title: `Official ${member.category} Membership Certificate`,
          issuedTo: memberDocumentName(member),
          issuer: "Islah Welfare Foundation (ISLAH)",
          issueDate: istDay(member.validFrom),
          validTill: member.validTill.toISOString().split("T")[0],
          status: expired ? "Expired" : member.status,
          details: {
            category: member.category,
            district: member.district,
            state: member.state,
            receiptNo: member.receiptNo,
          },
        },
      });
      return;
    }

    // 4. Approved volunteer, mentor, sponsor or partner registration, by its application number
    if (/^ISLAH-[A-Z]{3}-\d{4}-\d+$/.test(cleanUpper)) {
      const application = await Application.findOne({ applicationId: cleanUpper, status: "Approved" });
      const title = application && REGISTRATION_TITLE[application.type];
      if (application && title) {
        res.json({
          success: true,
          verified: true,
          data: {
            documentNo: application.applicationId,
            documentType: "registration",
            title,
            issuedTo: registrationName(application),
            issuer: "Islah Welfare Foundation (ISLAH)",
            issueDate: istDay(application.approvedAt || application.updatedAt),
            validTill: null,
            status: "Verified",
            details: {},
          },
        });
        return;
      }
    }

    // 5. Check known Statutory documents
    // Exact numbers only — partial input like "2" must not "verify" a registration.
    const statutoryMatch = Object.entries(await statutoryDocs()).find(([key]) => key.toUpperCase() === cleanUpper);

    if (statutoryMatch) {
      const [matchedKey, meta] = statutoryMatch;
      res.json({
        success: true,
        verified: true,
        data: {
          documentNo: matchedKey,
          documentType: meta.type,
          title: meta.title,
          issuedTo: meta.issuedTo,
          issuer: "Government Statutory Authority / Islah Welfare Foundation",
          issueDate: meta.issueDate || null,
          validTill: null,
          status: "Verified",
          details: meta.details,
        },
      });
      return;
    }

    // Not found
    res.status(404).json({
      success: false,
      verified: false,
      message: `No document matching '${cleanNo}' was found in the official ISLAH registry.`,
    });
  } catch (error) {
    console.error("verifyDocument error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
}
