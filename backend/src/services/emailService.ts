import { getOrgProfile } from "./orgProfile.js";
import nodemailer from "nodemailer";
import { SiteSetting } from "../models/SiteSetting.js";
import { emailInLanguage } from "./translationService.js";
import { keepAlive } from "../utils/keepAlive.js";
import { siteAddress, siteUrl } from "../utils/siteUrl.js";
import { generateAcknowledgementCardPdfBuffer } from "./receiptPdfService.js";
import { generateReceiptPdfBuffer, type ReceiptPdfData } from "./donationReceiptPdf.js";

export interface EmailAttachment {
  filename: string;
  content?: Buffer | string;
  path?: string;
  contentType?: string;
}

export interface EmailOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
  attachments?: EmailAttachment[];
  /** The person's language: used when staff have approved the email's wording in it. */
  language?: string;
}

let transporter: nodemailer.Transporter | null = null;

const smtpLogin = () => ({
  user: process.env.SMTP_USER || process.env.GMAIL_USER,
  pass: process.env.SMTP_PASS || process.env.GMAIL_APP_PASSWORD,
});

/** False until a mailbox is set up in the server's environment; no email leaves the website before that. */
export function isEmailConfigured(): boolean {
  const { user, pass } = smtpLogin();
  return Boolean(user && pass);
}

function getTransporter(): nodemailer.Transporter | null {
  if (transporter) return transporter;

  const host = process.env.SMTP_HOST || "smtp.gmail.com";
  const port = parseInt(process.env.SMTP_PORT || "587", 10);
  const { user, pass } = smtpLogin();

  if (!user || !pass) {
    return null;
  }

  transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: {
      user,
      pass,
    },
  });

  return transporter;
}

/**
 * Sends an email through the mailbox set in the environment. True only when the mail server accepted it.
 * Without a mailbox the email is printed to the server log and the answer is false: nothing was sent.
 */
export function sendEmail(options: EmailOptions): Promise<boolean> {
  return keepAlive(
    emailInLanguage(options, options.language)
      .catch(() => options)
      .then(deliver)
  );
}

async function deliver(options: EmailOptions): Promise<boolean> {
  const fromEmail = process.env.FROM_EMAIL || process.env.SMTP_USER || "info@iwfindia.org";
  const fromAddress = `"ISLAH Welfare Foundation" <${fromEmail}>`;

  const mailer = getTransporter();

  if (!mailer) {
    // Development / Local Mock Logger (Zero Cost)
    console.log("\n=======================================================");
    console.log("📨 [DEV MOCK EMAIL] SMTP Not Configured — Mock Output:");
    console.log(`To:          ${options.to}`);
    console.log(`Subject:     ${options.subject}`);
    if (options.attachments && options.attachments.length > 0) {
      const attSummary = options.attachments
        .map((a) => `${a.filename} (${Buffer.isBuffer(a.content) ? `${Math.round(a.content.length / 1024)} KB` : "attached"})`)
        .join(", ");
      console.log(`Attachments: 📎 ${attSummary}`);
    }
    console.log("-------------------------------------------------------");
    const previewText = options.text || options.html.replace(/<[^>]*>?/gm, "").replace(/\s+/g, " ").trim();
    console.log(`Content Preview:\n${previewText.slice(0, 320)}...`);
    console.log("=======================================================\n");
    return false;
  }

  try {
    const info = await mailer.sendMail({
      from: fromAddress,
      to: options.to,
      subject: options.subject,
      html: options.html,
      text: options.text || options.html.replace(/<[^>]*>?/gm, ""),
      attachments: options.attachments,
    });

    console.log(`📧 [EMAIL SENT] MessageId: ${info.messageId} to ${options.to}`);
    return true;
  } catch (error) {
    console.error(`❌ [EMAIL ERROR] Failed sending to ${options.to}:`, error);
    return false;
  }
}

/**
 * Responsive HTML Email Layout Wrapper matching ISLAH Welfare Foundation Branding
 */
export async function wrapEmailTemplate(title: string, preheaderText: string, bodyContent: string): Promise<string> {
  const org = await getOrgProfile(); // legal & contact details from the CMS
  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
  <style>
    body { margin: 0; padding: 0; background-color: #f1f5f9; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1e293b; -webkit-font-smoothing: antialiased; }
    table { border-collapse: collapse; }
    img { border: 0; outline: none; text-decoration: none; display: block; }
    @media only screen and (max-width: 620px) {
      .email-container { width: 100% !important; margin: 0 !important; }
      .p-mobile { padding: 20px 16px !important; }
      .text-sm-mobile { font-size: 13px !important; }
    }
  </style>
</head>
<body style="margin: 0; padding: 24px 0; background-color: #f1f5f9;">
  <!-- Preheader text for inbox preview -->
  <span style="display: none; font-size: 1px; color: #f1f5f9; line-height: 1px; max-height: 0px; max-width: 0px; opacity: 0; overflow: hidden;">
    ${preheaderText}
  </span>

  <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0">
    <tr>
      <td align="center">
        <!-- Container -->
        <table role="presentation" class="email-container" width="600" border="0" cellspacing="0" cellpadding="0" style="max-width: 600px; width: 100%; background-color: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 20px rgba(0,0,0,0.06); border: 1px solid #e2e8f0; margin: 0 auto;">
          
          <!-- Brand Header -->
          <tr>
            <td style="background-color: #071527; padding: 28px 32px; text-align: center; border-bottom: 3px solid #f97316;">
              <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="center">
                    <div style="font-size: 22px; font-weight: 800; color: #ffffff; letter-spacing: 0.5px; text-transform: uppercase;">
                      ISLAH WELFARE FOUNDATION
                    </div>
                    <div style="font-size: 12px; color: #f97316; font-weight: 600; margin-top: 4px; letter-spacing: 0.8px; text-transform: uppercase;">
                      Bridging Hope, Empowering Lives • Darbhanga, Bihar
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Body -->
          <tr>
            <td class="p-mobile" style="padding: 32px 36px; background-color: #ffffff;">
              ${bodyContent}
            </td>
          </tr>

          <!-- Statutory Trust Badge -->
          <tr>
            <td style="background-color: #f8fafc; padding: 18px 32px; border-top: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0;">
              <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="font-size: 11px; color: #64748b; line-height: 1.5; text-align: center;">
                    <strong style="color: #071527;">${org.name}</strong> is a ${org.constitution.toLowerCase()} (Reg. No: ${org.regNo}, PAN: ${org.pan}).<br>
                    Registered under <strong style="color: #059669;">Section ${org.reg12ABSection} (formerly 12A) &amp; approved under Section ${org.approval80GSection} (formerly 80G)</strong> of the Income-tax Act, 2025 (Registration URN: ${org.reg12AB}; Approval URN: ${org.approval80G}).
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color: #071527; padding: 24px 32px; text-align: center; color: #94a3b8; font-size: 11px; line-height: 1.6;">
              <div style="color: #cbd5e1; font-weight: 600; margin-bottom: 6px;">
                Registered Office: ${org.registeredAddress}<br>
                Administrative Office: ${org.adminOffice}
              </div>
              <div>
                Phone: <a href="tel:${org.phone.replace(/\s+/g, "")}" style="color: #f97316; text-decoration: none; font-weight: bold;">${org.phone}</a> &nbsp;•&nbsp; 
                Email: <a href="mailto:${org.email}" style="color: #38bdf8; text-decoration: none;">${org.email}</a> &nbsp;•&nbsp; 
                Web: <a href="https://${org.website.replace(/^https?:\/\//, "")}" style="color: #38bdf8; text-decoration: none;">${org.website}</a>
              </div>
              <div style="margin-top: 12px; font-size: 10px; color: #64748b;">
                © ${new Date().getFullYear()} ISLAH Welfare Foundation. All rights reserved. This is an official system-generated notification.
              </div>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `;
}

// ─────────────────────────────────────────────────────────────────────────────
// TOUCHPOINT 1: 80G DONATION RECEIPT & ACKNOWLEDGEMENT (WITH PDF ATTACHMENT)
// ─────────────────────────────────────────────────────────────────────────────

export interface DonationReceiptEmailPayload {
  donorName: string;
  donorType?: string;
  email: string;
  phone?: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  receiptNo: string;
  amount: number;
  cause: string;
  paymentMode: string;
  pan?: string;
  taxExemption?: boolean;
  transactionId?: string;
  createdAt?: string | Date;
  /** Public donation reference, ISLAH-DON-YEAR-XXXXX. */
  donationRef?: string;
  /** When set, a Donor Acknowledgement Card PDF is attached as well. */
  certificateNo?: string;
  frequency?: string;
  /** Human-readable purpose / programme from the donation form. */
  purpose?: string;
  language?: string;
}

export async function sendReceiptEmail(
  to: string,
  data: DonationReceiptEmailPayload
): Promise<boolean> {
  let pdfBuffer: Buffer | undefined;

  try {
    pdfBuffer = await generateReceiptPdfBuffer({
      receiptNo: data.receiptNo,
      donorName: data.donorName,
      donorType: data.donorType,
      email: data.email || to,
      phone: data.phone,
      address: data.address,
      city: data.city,
      state: data.state,
      pincode: data.pincode,
      amount: data.amount,
      financialType: data.cause,
      frequency: data.frequency,
      paymentMode: data.paymentMode,
      pan: data.pan,
      taxExemption: data.taxExemption,
      transactionId: data.transactionId,
      createdAt: data.createdAt,
    });
  } catch (err: any) {
    console.warn("⚠️ [PDF GENERATION WARNING] Could not generate receipt PDF buffer:", err.message);
  }

  let cardBuffer: Buffer | undefined;
  if (data.certificateNo) {
    try {
      cardBuffer = await generateAcknowledgementCardPdfBuffer({
        donorName: data.donorName,
        amount: data.amount,
        purpose: data.purpose || data.cause,
        certificateNo: data.certificateNo,
        donationRef: data.donationRef,
        createdAt: data.createdAt,
      });
    } catch (err: any) {
      console.warn("⚠️ [PDF GENERATION WARNING] Could not generate acknowledgement card:", err.message);
    }
  }

  // Only donors who asked for tax documentation (and gave a PAN) get tax wording.
  const taxRequested = Boolean(data.taxExemption && data.pan);
  const verifyUrl = siteUrl(`/verify?ref=${encodeURIComponent(data.receiptNo)}`);
  const formattedAmount = `₹${Number(data.amount).toLocaleString("en-IN")}`;
  const title = `${taxRequested ? "Donation Receipt & Tax Documentation Request" : "Donation Receipt"}: ${data.receiptNo} - ISLAH Welfare Foundation`;
  const preheader = `Thank you for your generous contribution of ${formattedAmount} towards ${data.purpose || data.cause}. Your receipt${cardBuffer ? " and acknowledgement card are" : " is"} attached.`;

  const bodyContent = `
    <div style="text-align: center; margin-bottom: 24px;">
      <div style="display: inline-block; padding: 6px 14px; background-color: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 9999px; color: #047857; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px;">
        ✓ Contribution Received &amp; Verified
      </div>
      <h2 style="font-size: 20px; font-weight: 800; color: #071527; margin: 12px 0 4px;">
        Thank You for Your Generosity!
      </h2>
      <p style="font-size: 13px; color: #64748b; margin: 0;">
        Your compassion directly touches vulnerable lives across rural Bihar.
      </p>
    </div>

    <p style="font-size: 14px; line-height: 1.6; color: #334155;">
      Dear <strong>${data.donorName}</strong>,
    </p>

    <p style="font-size: 14px; line-height: 1.6; color: #334155;">
      On behalf of everyone at <strong>ISLAH Welfare Foundation</strong> and the families we serve, we extend our heartfelt gratitude for your contribution of <strong style="color: #059669;">${formattedAmount}</strong> towards <strong>${data.cause}</strong>.
    </p>

    <!-- Receipt Details Table -->
    <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; margin: 20px 0; overflow: hidden;">
      ${
        data.donationRef
          ? `
      <tr>
        <td style="padding: 12px 16px; border-bottom: 1px solid #e2e8f0; font-size: 12px; color: #64748b;">Donation Reference:</td>
        <td style="padding: 12px 16px; border-bottom: 1px solid #e2e8f0; font-size: 13px; font-weight: 700; color: #071527; text-align: right; font-family: monospace;">${data.donationRef}</td>
      </tr>`
          : ""
      }
      <tr>
        <td style="padding: 12px 16px; border-bottom: 1px solid #e2e8f0; font-size: 12px; color: #64748b;">Receipt Number:</td>
        <td style="padding: 12px 16px; border-bottom: 1px solid #e2e8f0; font-size: 13px; font-weight: 700; color: #071527; text-align: right; font-family: monospace;">${data.receiptNo}</td>
      </tr>
      <tr>
        <td style="padding: 12px 16px; border-bottom: 1px solid #e2e8f0; font-size: 12px; color: #64748b;">Donation Amount:</td>
        <td style="padding: 12px 16px; border-bottom: 1px solid #e2e8f0; font-size: 14px; font-weight: 800; color: #059669; text-align: right;">${formattedAmount}</td>
      </tr>
      <tr>
        <td style="padding: 12px 16px; border-bottom: 1px solid #e2e8f0; font-size: 12px; color: #64748b;">Cause / Purpose:</td>
        <td style="padding: 12px 16px; border-bottom: 1px solid #e2e8f0; font-size: 13px; font-weight: 600; color: #071527; text-align: right;">${data.cause}</td>
      </tr>
      <tr>
        <td style="padding: 12px 16px; border-bottom: 1px solid #e2e8f0; font-size: 12px; color: #64748b;">Payment Mode:</td>
        <td style="padding: 12px 16px; border-bottom: 1px solid #e2e8f0; font-size: 13px; font-weight: 600; color: #071527; text-align: right;">${data.paymentMode}</td>
      </tr>
      ${
        taxRequested
          ? `
      <tr>
        <td style="padding: 12px 16px; border-bottom: 1px solid #e2e8f0; font-size: 12px; color: #64748b;">Donor PAN:</td>
        <td style="padding: 12px 16px; border-bottom: 1px solid #e2e8f0; font-size: 13px; font-weight: 700; color: #071527; text-align: right; font-family: monospace;">${data.pan}</td>
      </tr>`
          : ""
      }
      ${
        data.transactionId
          ? `
      <tr>
        <td style="padding: 12px 16px; font-size: 12px; color: #64748b;">Transaction Reference:</td>
        <td style="padding: 12px 16px; font-size: 12px; color: #475569; text-align: right; font-family: monospace;">${data.transactionId}</td>
      </tr>`
          : ""
      }
    </table>

    <div style="background-color: #eff6ff; border-left: 4px solid #3b82f6; border-radius: 8px; padding: 14px 16px; margin: 20px 0; font-size: 12px; color: #1e40af; line-height: 1.5;">
      ${
        taxRequested
          ? "<strong>Tax documentation:</strong> We have recorded your request for tax-deduction documentation. It is issued only where ISLAH is eligible and the applicable legal requirements are met — a donation does not automatically qualify for a tax deduction. Please retain this receipt for your records."
          : "<strong>Your documents:</strong> Your donation receipt" + (cardBuffer ? " and Donor Acknowledgement Card are" : " is") + " attached to this email for your records."
      }
    </div>

    <p style="font-size: 13px; color: #64748b; line-height: 1.6;">
      You can independently verify this receipt anytime on our portal at 
      <a href="${verifyUrl}" style="color: #f97316; font-weight: bold; text-decoration: none;">${siteAddress("/verify")}</a> 
      using receipt number <strong>${data.receiptNo}</strong>.
    </p>

    <div style="margin-top: 24px; text-align: center;">
      <a href="${verifyUrl}" style="display: inline-block; background-color: #071527; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 13px; padding: 12px 28px; border-radius: 10px;">
        Verify Receipt Online
      </a>
    </div>
  `;

  const html = await wrapEmailTemplate(title, preheader, bodyContent);

  const attachments: EmailAttachment[] = [];
  if (pdfBuffer) {
    attachments.push({
      filename: `ISLAH_Donation_Receipt_${data.receiptNo}.pdf`.replace(/[\/]/g, "-"),
      content: pdfBuffer,
      contentType: "application/pdf",
    });
  }
  if (cardBuffer) {
    attachments.push({
      filename: `ISLAH_Donor_Acknowledgement_Card_${data.certificateNo}.pdf`.replace(/[\/]/g, "-"),
      content: cardBuffer,
      contentType: "application/pdf",
    });
  }

  return sendEmail({
    to,
    subject: title,
    html,
    language: data.language,
    attachments: attachments.length > 0 ? attachments : undefined,
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// TOUCHPOINT 2: INBOUND APPLICATION ACKNOWLEDGEMENT (VOLUNTEER / CAREER / CSR)
// ─────────────────────────────────────────────────────────────────────────────

export interface ApplicationAcknowledgementPayload {
  applicationId: string;
  type: "volunteer" | "mentor" | "partner" | "sponsor" | "career" | string;
  fullName: string;
  email: string;
  phone?: string;
  organization?: string;
  selectedSectors?: string[];
  message?: string;
  resumeFileName?: string;
  language?: string;
}

export async function sendInboundApplicationAcknowledgementEmail(
  to: string,
  app: ApplicationAcknowledgementPayload
): Promise<boolean> {
  const typeDisplayMap: Record<string, string> = {
    volunteer: "Community Volunteer Programme",
    mentor: "Youth & Skill Mentorship",
    partner: "CSR & Institutional Partnership",
    sponsor: "Philanthropic Sponsorship",
    career: "Careers & Open Positions",
  };

  const readableType = typeDisplayMap[app.type.toLowerCase()] || `${app.type.toUpperCase()} Application`;
  const title = `Application Received: ${readableType} (${app.applicationId}) - ISLAH`;
  const preheader = `We have received your ${readableType} submission (Ref: ${app.applicationId}). Our committee is reviewing your profile.`;

  const bodyContent = `
    <div style="text-align: center; margin-bottom: 24px;">
      <div style="display: inline-block; padding: 6px 14px; background-color: #eff6ff; border: 1px solid #bfdbfe; border-radius: 9999px; color: #1d4ed8; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px;">
        Application Registered
      </div>
      <h2 style="font-size: 20px; font-weight: 800; color: #071527; margin: 12px 0 4px;">
        Thank You for Reaching Out to ISLAH!
      </h2>
      <p style="font-size: 13px; color: #64748b; margin: 0;">
        We have safely received your submission for <strong>${readableType}</strong>.
      </p>
    </div>

    <p style="font-size: 14px; line-height: 1.6; color: #334155;">
      Dear <strong>${app.fullName}</strong>,
    </p>

    <p style="font-size: 14px; line-height: 1.6; color: #334155;">
      Thank you for your willingness to join hands with ISLAH Welfare Foundation. Organizations and individuals like you are the true driving force behind our rural development initiatives.
    </p>

    <!-- Application Summary -->
    <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; margin: 20px 0; overflow: hidden;">
      <tr>
        <td style="padding: 12px 16px; border-bottom: 1px solid #e2e8f0; font-size: 12px; color: #64748b;">Application ID:</td>
        <td style="padding: 12px 16px; border-bottom: 1px solid #e2e8f0; font-size: 13px; font-weight: 700; color: #071527; text-align: right; font-family: monospace;">${app.applicationId}</td>
      </tr>
      <tr>
        <td style="padding: 12px 16px; border-bottom: 1px solid #e2e8f0; font-size: 12px; color: #64748b;">Programme / Category:</td>
        <td style="padding: 12px 16px; border-bottom: 1px solid #e2e8f0; font-size: 13px; font-weight: 600; color: #071527; text-align: right;">${readableType}</td>
      </tr>
      ${
        app.organization
          ? `
      <tr>
        <td style="padding: 12px 16px; border-bottom: 1px solid #e2e8f0; font-size: 12px; color: #64748b;">Organization / Entity:</td>
        <td style="padding: 12px 16px; border-bottom: 1px solid #e2e8f0; font-size: 13px; font-weight: 600; color: #071527; text-align: right;">${app.organization}</td>
      </tr>`
          : ""
      }
      ${
        app.selectedSectors && app.selectedSectors.length > 0
          ? `
      <tr>
        <td style="padding: 12px 16px; border-bottom: 1px solid #e2e8f0; font-size: 12px; color: #64748b;">Sectors of Interest:</td>
        <td style="padding: 12px 16px; border-bottom: 1px solid #e2e8f0; font-size: 12px; color: #334155; text-align: right;">${app.selectedSectors.join(", ")}</td>
      </tr>`
          : ""
      }
      ${
        app.resumeFileName
          ? `
      <tr>
        <td style="padding: 12px 16px; font-size: 12px; color: #64748b;">Attached Document:</td>
        <td style="padding: 12px 16px; font-size: 12px; color: #047857; font-weight: 600; text-align: right;">📎 ${app.resumeFileName}</td>
      </tr>`
          : ""
      }
    </table>

    <div style="background-color: #fff7ed; border-left: 4px solid #f97316; border-radius: 8px; padding: 14px 16px; margin: 20px 0; font-size: 12px; color: #9a3412; line-height: 1.5;">
      <strong>What Happens Next?</strong><br>
      Our project committee reviews inbound profiles weekly. If your skills or institutional proposal align with our active operational requirements, our coordinator will reach out directly to your registered email or phone number within <strong>2 to 4 working days</strong>.
    </div>

    <p style="font-size: 13px; color: #64748b; line-height: 1.6;">
      Should you need to update any information or share additional documentation, please reply directly to this email or write to us quoting your reference <strong>${app.applicationId}</strong>.
    </p>
  `;

  const html = await wrapEmailTemplate(title, preheader, bodyContent);

  return sendEmail({
    to,
    subject: title,
    html,
    language: app.language,
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// TOUCHPOINT 3: CONTACT FORM ENQUIRY ACKNOWLEDGEMENT
// ─────────────────────────────────────────────────────────────────────────────

export interface ContactAcknowledgementPayload {
  name: string;
  email: string;
  phone?: string;
  subject?: string;
  message: string;
  referenceNumber?: string;
  cityDistrict?: string;
  state?: string;
  language?: string;
}

export async function sendContactAcknowledgementEmail(
  to: string,
  contact: ContactAcknowledgementPayload
): Promise<boolean> {
  const ref = contact.referenceNumber || `ISLAH-ENQ-${Date.now().toString().slice(-6)}`;
  const title = `Enquiry Received: ${contact.subject || "General Query"} (Ref: ${ref})`;
  const preheader = `Thank you for contacting ISLAH Welfare Foundation. We have received your query (Ref: ${ref}) and will revert shortly.`;

  const bodyContent = `
    <div style="text-align: center; margin-bottom: 24px;">
      <div style="display: inline-block; padding: 6px 14px; background-color: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 9999px; color: #334155; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px;">
        Enquiry Logged
      </div>
      <h2 style="font-size: 20px; font-weight: 800; color: #071527; margin: 12px 0 4px;">
        We Received Your Message
      </h2>
      <p style="font-size: 13px; color: #64748b; margin: 0;">
        Reference Ticket: <strong style="color: #071527; font-family: monospace;">${ref}</strong>
      </p>
    </div>

    <p style="font-size: 14px; line-height: 1.6; color: #334155;">
      Dear <strong>${contact.name}</strong>,
    </p>

    <p style="font-size: 14px; line-height: 1.6; color: #334155;">
      Thank you for writing to ISLAH Welfare Foundation. This email confirms that your communication has been registered with our community helpdesk.
    </p>

    <!-- Message Recap -->
    <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 16px 20px; margin: 20px 0;">
      <div style="font-size: 11px; text-transform: uppercase; color: #64748b; font-weight: 700; letter-spacing: 0.5px; margin-bottom: 6px;">
        Subject: ${contact.subject || "General Inquiry"}
      </div>
      <div style="font-size: 13px; color: #1e293b; font-style: italic; line-height: 1.5;">
        "${contact.message}"
      </div>
    </div>

    <p style="font-size: 13px; color: #64748b; line-height: 1.6;">
      Our coordination team at the Darbhanga or New Delhi secretariat will examine your query and get back to you within <strong>24 to 48 business hours</strong>.
    </p>

    <p style="font-size: 13px; color: #64748b; line-height: 1.6;">
      For emergency medical interventions or immediate ambulance dispatch in our operational villages, please call us directly at <strong style="color: #f97316;">${(await getOrgProfile()).phone}</strong>.
    </p>
  `;

  const html = await wrapEmailTemplate(title, preheader, bodyContent);

  return sendEmail({
    to,
    subject: title,
    html,
    language: contact.language,
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// TOUCHPOINT 4: APPLICATION STATUS UPDATE (TRIGGERED FROM CMS ADMIN)
// ─────────────────────────────────────────────────────────────────────────────

export interface ApplicationStatusUpdatePayload {
  applicationId: string;
  type: string;
  fullName: string;
  newStatus: string;
  reviewNotes?: string;
}

export async function sendApplicationStatusUpdateEmail(
  to: string,
  payload: ApplicationStatusUpdatePayload
): Promise<boolean> {
  const statusColors: Record<string, { bg: string; border: string; text: string; header: string }> = {
    Shortlisted: {
      bg: "#ecfdf5",
      border: "#a7f3d0",
      text: "#047857",
      header: "Congratulations! Your Application is Shortlisted",
    },
    Approved: {
      bg: "#ecfdf5",
      border: "#a7f3d0",
      text: "#047857",
      header: "Welcome! Your Application Has Been Approved",
    },
    "Under Review": {
      bg: "#eff6ff",
      border: "#bfdbfe",
      text: "#1d4ed8",
      header: "Your Profile is Under Panel Review",
    },
    Contacted: {
      bg: "#fff7ed",
      border: "#fed7aa",
      text: "#c2410c",
      header: "Our Team is in Touch With You",
    },
    Rejected: {
      bg: "#f8fafc",
      border: "#e2e8f0",
      text: "#475569",
      header: "Update on Your Application with ISLAH",
    },
  };

  const org = await getOrgProfile();
  const style = statusColors[payload.newStatus] || {
    bg: "#f8fafc",
    border: "#e2e8f0",
    text: "#071527",
    header: `Application Update: ${payload.newStatus}`,
  };

  const title = `Status Update: ${payload.newStatus} - ${payload.applicationId} (ISLAH)`;
  const preheader = `Your ${payload.type} application with ISLAH Welfare Foundation has been marked as ${payload.newStatus}.`;

  const bodyContent = `
    <div style="text-align: center; margin-bottom: 24px;">
      <div style="display: inline-block; padding: 6px 14px; background-color: ${style.bg}; border: 1px solid ${style.border}; border-radius: 9999px; color: ${style.text}; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px;">
        Status: ${payload.newStatus}
      </div>
      <h2 style="font-size: 20px; font-weight: 800; color: #071527; margin: 12px 0 4px;">
        ${style.header}
      </h2>
      <p style="font-size: 13px; color: #64748b; margin: 0;">
        Application Reference: <strong style="color: #071527; font-family: monospace;">${payload.applicationId}</strong>
      </p>
    </div>

    <p style="font-size: 14px; line-height: 1.6; color: #334155;">
      Dear <strong>${payload.fullName}</strong>,
    </p>

    <p style="font-size: 14px; line-height: 1.6; color: #334155;">
      This is an official update regarding your <strong>${payload.type}</strong> application submitted to ISLAH Welfare Foundation.
    </p>

    ${
      payload.newStatus === "Shortlisted"
        ? `
      <div style="background-color: #ecfdf5; border-left: 4px solid #059669; border-radius: 8px; padding: 14px 16px; margin: 20px 0; font-size: 13px; color: #065f46; line-height: 1.6;">
        <strong>Next Steps:</strong> Your profile has met our initial qualification criteria. Our outreach team will reach out to schedule an introductory video call or field briefing session. Please keep an eye on your phone and email.
      </div>`
        : payload.newStatus === "Approved"
        ? `
      <div style="background-color: #ecfdf5; border-left: 4px solid #059669; border-radius: 8px; padding: 14px 16px; margin: 20px 0; font-size: 13px; color: #065f46; line-height: 1.6;">
        <strong>Official Approval:</strong> We are pleased to formally welcome you to the ISLAH initiative. You will shortly receive an onboarding kit with your assignment details and point of contact.
      </div>`
        : payload.newStatus === "Rejected"
        ? `
      <div style="background-color: #f8fafc; border-left: 4px solid #94a3b8; border-radius: 8px; padding: 14px 16px; margin: 20px 0; font-size: 13px; color: #475569; line-height: 1.6;">
        While we were impressed with your enthusiasm, we are unable to advance your application for this specific cycle due to operational constraints. We will maintain your record in our talent repository for future opportunities.
      </div>`
        : ""
    }

    ${
      payload.reviewNotes
        ? `
      <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px 16px; margin: 20px 0; font-size: 12px; color: #334155;">
        <strong style="color: #071527;">Notes from Review Committee:</strong><br>
        "${payload.reviewNotes}"
      </div>`
        : ""
    }

    <p style="font-size: 13px; color: #64748b; line-height: 1.6;">
      If you have questions regarding this update, please reply to this email or reach us at <a href="mailto:${org.email}" style="color: #f97316; font-weight: bold; text-decoration: none;">${org.email}</a>.
    </p>
  `;

  const html = await wrapEmailTemplate(title, preheader, bodyContent);

  return sendEmail({
    to,
    subject: title,
    html,
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// TOUCHPOINT 5: MEMBERSHIP CARD ACTIVATION EMAIL
// ─────────────────────────────────────────────────────────────────────────────

export async function sendMembershipCardEmail(
  to: string,
  member: {
    name: string;
    memberNo: string;
    category: string;
    validTill: string;
    annualFee: number;
    receiptNo?: string;
    language?: string;
  }
): Promise<boolean> {
  const title = `Membership Activated: ${member.memberNo} (${member.category} Card) - ISLAH`;
  const preheader = `Congratulations ${member.name}, your official ISLAH Community Membership (${member.category} Card) is now active!`;

  const bodyContent = `
    <div style="text-align: center; margin-bottom: 24px;">
      <div style="display: inline-block; padding: 6px 14px; background-color: #fef3c7; border: 1px solid #fde68a; border-radius: 9999px; color: #92400e; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px;">
        ★ Official Member Card Issued
      </div>
      <h2 style="font-size: 20px; font-weight: 800; color: #071527; margin: 12px 0 4px;">
        Welcome to the ISLAH Family!
      </h2>
      <p style="font-size: 13px; color: #64748b; margin: 0;">
        Official Non-Executive Community Membership Confirmation
      </p>
    </div>

    <p style="font-size: 14px; line-height: 1.6; color: #334155;">
      Dear <strong>${member.name}</strong>,
    </p>

    <p style="font-size: 14px; line-height: 1.6; color: #334155;">
      Congratulations! Your <strong>${member.category} Card</strong> membership with ISLAH Welfare Foundation has been successfully registered and activated.
    </p>

    <!-- Digital Card Preview -->
    <div style="background: linear-gradient(135deg, #071527 0%, #0f2b48 100%); color: #ffffff; padding: 24px; border-radius: 16px; margin: 24px 0; border: 1px solid #1e3a5f; box-shadow: 0 10px 25px rgba(7, 21, 39, 0.3);">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;">
        <span style="font-size: 11px; font-weight: 800; letter-spacing: 1px; color: #f97316; text-transform: uppercase;">ISLAH COMMUNITY MEMBER</span>
        <span style="background-color: #ffffff; color: #071527; font-size: 10px; font-weight: 900; padding: 3px 10px; border-radius: 9999px; text-transform: uppercase;">${member.category}</span>
      </div>
      <div style="font-size: 22px; font-weight: 900; font-family: monospace; letter-spacing: 1px; margin-bottom: 12px;">
        ${member.memberNo}
      </div>
      <div style="font-size: 14px; font-weight: 700; margin-bottom: 6px;">
        ${member.name}
      </div>
      <div style="font-size: 11px; color: #94a3b8; border-top: 1px solid rgba(255,255,255,0.1); padding-top: 10px; margin-top: 10px;">
        Valid Through: <strong style="color: #ffffff;">${member.validTill}</strong> &nbsp;•&nbsp; Status: <strong style="color: #34d399;">Active</strong>
      </div>
    </div>

    <p style="font-size: 13px; color: #64748b; line-height: 1.6;">
      You can view, verify, and download your high-resolution digital membership card anytime by logging in with your Member ID at 
      <a href="${siteUrl("/my-account")}" style="color: #f97316; font-weight: bold; text-decoration: none;">${siteAddress("/my-account")}</a>.
    </p>
  `;

  const html = await wrapEmailTemplate(title, preheader, bodyContent);

  return sendEmail({
    to,
    subject: title,
    html,
    language: member.language,
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// TOUCHPOINT 6: VERIFICATION OTP EMAIL
// ─────────────────────────────────────────────────────────────────────────────

/** To the old email after a mobile number or email was changed in My Account. */
export async function sendContactChangedEmail(to: string, what: "mobile number" | "email" | string): Promise<boolean> {
  const title = `Your ${what} was changed - ISLAH My Account`;
  const bodyContent = `
    <h2 style="font-size: 20px; font-weight: 800; color: #071527; margin: 0 0 12px;">Your ${what} was changed</h2>
    <p style="font-size: 14px; color: #334155; line-height: 1.6; margin: 0;">
      The ${what} on your ISLAH account was changed in My Account and confirmed with a one-time code.
      If you made this change, you do not need to do anything. If you did not, please contact our office at once.
    </p>
  `;
  const html = await wrapEmailTemplate(title, `The ${what} on your ISLAH account was changed.`, bodyContent);
  return sendEmail({ to, subject: title, html });
}

export async function sendOtpEmail(to: string, otp: string): Promise<boolean> {
  const title = `Your Verification Code: ${otp} - ISLAH Member Portal`;
  const preheader = `Your One-Time Password (OTP) for ISLAH Portal verification is ${otp}. Valid for 10 minutes.`;

  const bodyContent = `
    <div style="text-align: center; margin-bottom: 24px;">
      <h2 style="font-size: 20px; font-weight: 800; color: #071527; margin: 0 0 6px;">
        One-Time Security Verification
      </h2>
      <p style="font-size: 13px; color: #64748b; margin: 0;">
        Use the one-time code below to verify your session.
      </p>
    </div>

    <div style="text-align: center; margin: 28px 0;">
      <div style="display: inline-block; background-color: #f8fafc; border: 2px dashed #071527; border-radius: 12px; padding: 16px 40px; font-size: 34px; font-weight: 900; letter-spacing: 8px; color: #071527; font-family: monospace;">
        ${otp}
      </div>
      <div style="font-size: 11px; color: #94a3b8; margin-top: 10px;">
        This code expires in 10 minutes. Do not disclose this code to anyone.
      </div>
    </div>
  `;

  const html = await wrapEmailTemplate(title, preheader, bodyContent);

  return sendEmail({
    to,
    subject: title,
    html,
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// TOUCHPOINT 7: FOUNDATION ADMIN INBOUND ALERT
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Which of the foundation's addresses gets the alert, until staff save others in the CMS (Settings › Alert
 * emails, setting "alert_emails"). Each one is a mailbox or an alias in Zoho Mail.
 */
const ALERT_ADDRESS = {
  donation: "donations@iwfindia.org",
  volunteer: "volunteer@iwfindia.org",
  mentor: "mentor@iwfindia.org",
  partner: "partner@iwfindia.org",
  sponsor: "sponsor@iwfindia.org",
  career: "careers@iwfindia.org",
} as const;

/** The saved address for a kind of form, or the built-in one. A failed read never stops an alert. */
async function alertAddress(department?: keyof typeof ALERT_ADDRESS): Promise<string> {
  const saved: any = await SiteSetting.findOne({ key: "alert_emails" })
    .select("data")
    .lean()
    .catch(() => null);
  const own = String(saved?.data?.[department || "general"] || "").trim();
  if (own) return own;
  return department
    ? ALERT_ADDRESS[department]
    : process.env.ADMIN_ALERT_EMAIL || process.env.SMTP_USER || "info@iwfindia.org";
}

/** A connection for many emails in a row. Close it when done. */
export function openBulkMailer(atOnce: number): nodemailer.Transporter {
  const port = parseInt(process.env.SMTP_PORT || "587", 10);
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port,
    secure: port === 465,
    auth: smtpLogin(),
    pool: true,
    maxConnections: atOnce,
    connectionTimeout: 10_000,
  } as nodemailer.TransportOptions);
}

/** One broadcast email to one person. Throws when the mail server does not accept it. */
export async function sendBroadcastEmail(
  mailer: nodemailer.Transporter,
  to: string,
  mail: { title: string; message: string; link?: { label: string; url: string }; name?: string; unsubscribeUrl?: string }
): Promise<void> {
  const paragraphs = mail.message.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const greeting = mail.name ? `Dear ${mail.name},` : "Dear friend,";
  const html = await wrapEmailTemplate(
    escapeHtml(mail.title),
    escapeHtml(paragraphs[0]?.slice(0, 140) || ""),
    `
    <h2 dir="auto" style="font-size: 20px; font-weight: 800; color: #071527; margin: 0 0 16px;">${escapeHtml(mail.title)}</h2>
    <p dir="auto" style="font-size: 14px; color: #334155; line-height: 1.6; margin: 0 0 14px;">${escapeHtml(greeting)}</p>
    ${paragraphs.map((p) => `<p dir="auto" style="font-size: 14px; color: #334155; line-height: 1.6; margin: 0 0 14px;">${escapeHtml(p).replace(/\n/g, "<br>")}</p>`).join("")}
    ${mail.link ? `<p style="margin: 22px 0 8px;"><a href="${escapeHtml(mail.link.url)}" style="display: inline-block; background-color: #c2410c; color: #ffffff; font-size: 14px; font-weight: 700; text-decoration: none; padding: 12px 22px; border-radius: 10px;">${escapeHtml(mail.link.label)}</a></p>` : ""}
    <p style="font-size: 11px; color: #64748b; line-height: 1.5; margin: 24px 0 0; padding-top: 14px; border-top: 1px solid #e2e8f0;">You get this email because you wrote to, joined or supported ISLAH Welfare Foundation. ${
      mail.unsubscribeUrl ? `<a href="${escapeHtml(mail.unsubscribeUrl)}" style="color: #64748b;">Unsubscribe</a>` : "The unsubscribe link comes here."
    }</p>
  `
  );
  await mailer.sendMail({
    from: `"ISLAH Welfare Foundation" <${process.env.FROM_EMAIL || process.env.SMTP_USER || "info@iwfindia.org"}>`,
    to,
    subject: mail.title,
    html,
    text: [greeting, ...paragraphs, mail.link ? `${mail.link.label}: ${mail.link.url}` : "", mail.unsubscribeUrl ? `Unsubscribe: ${mail.unsubscribeUrl}` : ""].filter(Boolean).join("\n\n"),
    ...(mail.unsubscribeUrl ? { headers: { "List-Unsubscribe": `<${mail.unsubscribeUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } } : {}),
  });
}

/** Alerts carry what visitors typed into the website's forms. */
const escapeHtml = (text: unknown) =>
  String(text ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export async function sendAdminInboundNotificationEmail(
  subject: string,
  details: {
    /** Left out for general enquiries, which go to ADMIN_ALERT_EMAIL. */
    department?: keyof typeof ALERT_ADDRESS;
    category: "Donation" | "Volunteer" | "Career" | "CSR / Partner" | "Contact" | "Tax Claim";
    title: string;
    items: { label: string; value: string }[];
  }
): Promise<boolean> {
  const to = await alertAddress(details.department);

  const rows = details.items
    .map(
      (item) => `
      <tr>
        <td style="padding: 10px 14px; border-bottom: 1px solid #e2e8f0; font-size: 12px; color: #64748b; font-weight: 600;">${escapeHtml(item.label)}:</td>
        <td style="padding: 10px 14px; border-bottom: 1px solid #e2e8f0; font-size: 12px; color: #071527; font-weight: 700; text-align: right;">${escapeHtml(item.value)}</td>
      </tr>`
    )
    .join("");

  const bodyContent = `
    <div style="text-align: center; margin-bottom: 20px;">
      <div style="display: inline-block; padding: 5px 12px; background-color: #fef2f2; border: 1px solid #fecaca; border-radius: 9999px; color: #b91c1c; font-size: 11px; font-weight: 800; text-transform: uppercase;">
        ⚡ Admin Notification Alert
      </div>
      <h2 style="font-size: 18px; font-weight: 800; color: #071527; margin: 10px 0 4px;">
        ${details.title}
      </h2>
    </div>

    <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; margin: 16px 0; overflow: hidden;">
      ${rows}
    </table>

    <div style="margin-top: 20px; text-align: center;">
      <a href="${process.env.CMS_URL || process.env.ADMIN_URL || siteUrl()}" style="display: inline-block; background-color: #071527; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 12px; padding: 10px 24px; border-radius: 8px;">
        Open Staff Admin CMS
      </a>
    </div>
  `;

  const html = await wrapEmailTemplate(`[ADMIN ALERT] ${escapeHtml(subject)}`, `New ${details.category} received on portal.`, bodyContent);

  return sendEmail({
    to,
    subject: `[ADMIN ALERT] ${subject}`,
    html,
  });
}
