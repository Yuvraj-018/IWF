import { getOrgProfile } from "./orgProfile.js";
import PDFDocument from "pdfkit";
import { SIGNATURE_PNG, SIGNATURE_RATIO } from "../assets/signature.js";
import { STAMP_PNG } from "../assets/stamp.js";
import { siteAddress } from "../utils/siteUrl.js";

export interface ReceiptPdfData {
  receiptNo: string;
  donorName: string;
  donorType?: string;
  email: string;
  phone?: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  amount: number;
  financialType: string;
  frequency?: string;
  paymentMode?: string;
  transactionId?: string;
  pan?: string;
  taxExemption?: boolean;
  createdAt?: string | Date;
}

/**
 * Converts a number into Indian Rupees words (e.g. 1500 -> "One Thousand Five Hundred Rupees Only")
 */
function numberToWordsINR(amount: number): string {
  const ones = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
    "Seventeen", "Eighteen", "Nineteen",
  ];
  const tens = [
    "", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety",
  ];

  function numToWords(n: number): string {
    if (n === 0) return "";
    if (n < 20) return ones[n];
    if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 !== 0 ? " " + ones[n % 10] : "");
    if (n < 1000) return ones[Math.floor(n / 100)] + " Hundred" + (n % 100 !== 0 ? " and " + numToWords(n % 100) : "");
    if (n < 100000) return numToWords(Math.floor(n / 1000)) + " Thousand" + (n % 1000 !== 0 ? " " + numToWords(n % 1000) : "");
    if (n < 10000000) return numToWords(Math.floor(n / 100000)) + " Lakh" + (n % 100000 !== 0 ? " " + numToWords(n % 100000) : "");
    return numToWords(Math.floor(n / 10000000)) + " Crore" + (n % 10000000 !== 0 ? " " + numToWords(n % 10000000) : "");
  }

  const rounded = Math.floor(amount);
  const words = numToWords(rounded);
  return (words ? words + " Rupees Only" : "Zero Rupees Only").trim();
}

/**
 * Generates an official, A4-sized 80G Tax-Deductible Donation Receipt PDF as a Buffer.
 */
/** One line, without repeating a city or state that the donor already wrote in the address. */
function addressLine(d: { address?: string; city?: string; state?: string; pincode?: string }): string {
  const parts = [d.address?.trim()].filter(Boolean) as string[];
  for (const part of [d.city, d.state, d.pincode]) {
    if (part && !parts.join(", ").toLowerCase().includes(part.trim().toLowerCase())) parts.push(part.trim());
  }
  return parts.join(", ") || "India";
}

export async function generateReceiptPdfBuffer(data: ReceiptPdfData): Promise<Buffer> {
  // Legal and contact details from the CMS (Organisation & Documents).
  const org = await getOrgProfile();
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: "A4",
        margin: 40,
        info: {
          Title: `Donation Receipt - ${data.receiptNo}`,
          Author: "ISLAH Welfare Foundation",
          Subject: "Official Donation Receipt",
          Keywords: "Donation, 80G, Tax Exemption, ISLAH, NGO, Charity",
        },
      });

      const chunks: Buffer[] = [];
      doc.on("data", (chunk: Buffer) => chunks.push(chunk));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", (err: Error) => reject(err));

      const navy = "#071527";
      const slateDark = "#1e293b";
      const slateLight = "#64748b";
      const orange = "#f97316";
      const emerald = "#059669";
      const lightBg = "#f8fafc";
      const borderColor = "#e2e8f0";

      // ── Outer Border ──
      doc
        .rect(30, 30, 535, 782)
        .lineWidth(1.5)
        .strokeColor(navy)
        .stroke();

      doc
        .rect(34, 34, 527, 774)
        .lineWidth(0.5)
        .strokeColor(orange)
        .stroke();

      // ── Header Banner ──
      doc.rect(35, 35, 525, 85).fill(navy);

      doc
        .fillColor("#ffffff")
        .font("Helvetica-Bold")
        .fontSize(20)
        .text(org.name.toUpperCase(), 45, 50, { align: "center" });

      doc
        .font("Helvetica")
        .fontSize(8.5)
        .fillColor("#cbd5e1")
        .text(
          `${org.constitution} | Reg. No: ${org.regNo} | PAN: ${org.pan}`,
          45,
          74,
          { align: "center" }
        );

      doc
        .text(
          `Registered Office: ${org.registeredAddress}`,
          45,
          84,
          { align: "center" }
        )
        .text(`Administrative Office: ${org.adminOffice}`, 45, 94, { align: "center" });

      doc
        .fillColor("#fed7aa")
        .font("Helvetica-Bold")
        .fontSize(8)
        .text(`Email: ${org.email}  •  Website: ${org.website}  •  Phone: ${org.phone}`, 45, 104, {
          align: "center",
        });

      // ── Receipt Badge & Statutory Notice ──
      doc.rect(35, 120, 525, 32).fill(lightBg);

      doc
        .fillColor(emerald)
        .font("Helvetica-Bold")
        .fontSize(13)
        .text(data.taxExemption && data.pan ? "OFFICIAL DONATION RECEIPT — TAX DOCUMENTATION REQUESTED" : "OFFICIAL DONATION RECEIPT", 45, 130, { align: "center" });

      // ── Receipt Details Grid ──
      const startY = 165;
      const leftColX = 50;
      const rightColX = 330;

      doc.font("Helvetica-Bold").fontSize(9).fillColor(slateDark);
      doc.text("Receipt Number:", leftColX, startY);
      doc.font("Helvetica").text(data.receiptNo, leftColX + 100, startY);

      doc.font("Helvetica-Bold").text("Date of Issue:", rightColX, startY);
      const issueDate = data.createdAt ? new Date(data.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : new Date().toLocaleDateString("en-IN");
      doc.font("Helvetica").text(issueDate, rightColX + 90, startY);

      doc.font("Helvetica-Bold").text("Payment Mode:", leftColX, startY + 18);
      doc.font("Helvetica").text(data.paymentMode || "Online Payment", leftColX + 100, startY + 18);

      doc.font("Helvetica-Bold").text("Transaction Ref:", rightColX, startY + 18);
      doc.font("Helvetica").text(data.transactionId || "Direct Gateway Capture", rightColX + 90, startY + 18);

      // Divider
      doc
        .moveTo(45, startY + 36)
        .lineTo(550, startY + 36)
        .lineWidth(0.5)
        .strokeColor(borderColor)
        .stroke();

      // ── Donor Information Box ──
      const donorBoxY = startY + 45;
      doc.rect(45, donorBoxY, 505, 110).fillAndStroke(lightBg, borderColor);

      doc.font("Helvetica-Bold").fontSize(10).fillColor(navy).text("DONOR PARTICULARS", 55, donorBoxY + 10);

      doc.font("Helvetica-Bold").fontSize(8.5).fillColor(slateDark).text("Donor Name:", 55, donorBoxY + 30);
      doc.font("Helvetica").text(data.donorName || "Supporter of ISLAH", 140, donorBoxY + 30);

      doc.font("Helvetica-Bold").text("Email Address:", 55, donorBoxY + 46);
      doc.font("Helvetica").text(data.email, 140, donorBoxY + 46);

      doc.font("Helvetica-Bold").text("Phone Number:", 55, donorBoxY + 62);
      doc.font("Helvetica").text(data.phone || "Not Disclosed", 140, donorBoxY + 62);

      doc.font("Helvetica-Bold").text("Address / State:", 55, donorBoxY + 78);
      const fullAddress = addressLine(data);
      doc.font("Helvetica").text(fullAddress, 140, donorBoxY + 78, { width: 390 });

      doc.font("Helvetica-Bold").text("Donor PAN:", 55, donorBoxY + 94);
      doc.font("Helvetica").fillColor(data.pan ? emerald : slateLight).text(data.pan ? data.pan.toUpperCase() : "Not provided (no tax documentation requested)", 140, donorBoxY + 94);

      // ── Contribution Itemization Table ──
      const tableTop = donorBoxY + 125;

      // Table Header
      doc.rect(45, tableTop, 505, 24).fill(navy);
      doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(8.5);
      doc.text("S.NO.", 55, tableTop + 7);
      doc.text("PURPOSE / CONTRIBUTION DESCRIPTION", 100, tableTop + 7);
      doc.text("FREQUENCY", 360, tableTop + 7);
      doc.text("AMOUNT (INR)", 450, tableTop + 7, { align: "right", width: 90 });

      // Table Row
      const rowY = tableTop + 24;
      doc.rect(45, rowY, 505, 45).fillAndStroke("#ffffff", borderColor);
      doc.fillColor(slateDark).font("Helvetica").fontSize(8.5);
      doc.text("01", 55, rowY + 10);

      doc.font("Helvetica-Bold").text(data.financialType || "General Charitable Corpus / Healthcare", 100, rowY + 10);
      doc.font("Helvetica").fontSize(7.5).fillColor(slateLight).text("Direct rural livelihood, healthcare or education intervention in Bihar", 100, rowY + 22);

      doc.fontSize(8.5).fillColor(slateDark).text(data.frequency || "One Time", 360, rowY + 10);
      // The PDF's built-in font has no rupee sign.
      const amount = `Rs. ${data.amount.toLocaleString("en-IN")}`;
      doc.font("Helvetica-Bold").text(amount, 450, rowY + 10, { align: "right", width: 90 });

      // Table Total Row
      const totalRowY = rowY + 45;
      doc.rect(45, totalRowY, 505, 26).fill(lightBg);
      doc.font("Helvetica-Bold").fontSize(9).fillColor(navy).text("TOTAL DONATION RECEIVED:", 100, totalRowY + 8);
      doc.fillColor(emerald).fontSize(11).text(amount, 450, totalRowY + 7, { align: "right", width: 90 });

      // Amount in Words
      const wordsY = totalRowY + 34;
      doc.font("Helvetica-Bold").fontSize(8.5).fillColor(slateDark).text("Amount in Words: ", 50, wordsY);
      doc.font("Helvetica-Oblique").fillColor(navy).text(numberToWordsINR(data.amount), 140, wordsY);

      // ── Statutory Tax Exemption Declaration (Section 80G) ──
      const taxBoxY = wordsY + 24;
      doc.rect(45, taxBoxY, 505, 80).fillAndStroke("#eff6ff", "#bfdbfe");

      doc.fillColor("#1e40af").font("Helvetica-Bold").fontSize(8.5).text("TAX INFORMATION (SECTION 80G & 12A)", 55, taxBoxY + 8);

      doc.font("Helvetica").fontSize(7.5).fillColor("#1e3a8a").text(
        (data.taxExemption && data.pan
          ? "• Tax documentation was requested. It is issued only where ISLAH is eligible and legal requirements are met.\n"
          : "• No tax-deduction documentation was requested for this contribution.\n") +
        `• Unique Registration Number (URN) / 80G Approval Order No: ${org.approval80G} issued by the Director of Income Tax (Exemptions).\n` +
        `• Section 12A Registration Order No: ${org.reg12AB}.\n` +
        "• This is an electronically generated and digitally authenticated receipt. No physical signature is required for claiming deduction.\n" +
        (data.taxExemption && data.pan
          ? "• Where eligible, ISLAH reports this contribution with your PAN; the official donor certificate follows."
          : "• To request tax documentation for this contribution, contact ISLAH with your PAN and this receipt number."),
        55,
        taxBoxY + 22,
        { lineGap: 2.5, width: 485 }
      );

      // ── Signatory & Verification Section ──
      const signY = taxBoxY + 92;

      // Left: Verification & QR code text
      doc.font("Helvetica-Bold").fontSize(8).fillColor(navy).text("VERIFICATION & AUDIT COMPLIANCE", 50, signY);
      doc.font("Helvetica").fontSize(7.5).fillColor(slateLight).text(
        `Receipt Hash / Token: ${data.receiptNo}\n` +
        `Online Verification: Visit ${siteAddress("/verify")} and enter the receipt number above to independently confirm authentic issuance.`,
        50,
        signY + 12,
        { width: 265, lineGap: 2 }
      );

      // Right: stamp and signature
      doc.rect(325, signY - 5, 225, 75).strokeColor(borderColor).stroke();
      doc.font("Helvetica-Bold").fontSize(8).fillColor(navy).text("FOR ISLAH WELFARE FOUNDATION", 403, signY + 3);
      try {
        doc.image(STAMP_PNG, 330, signY - 1, { width: 67, height: 67 });
        const sigH = 32;
        doc.image(SIGNATURE_PNG, 492, signY + 14, { width: sigH * SIGNATURE_RATIO, height: sigH });
      } catch {
        /* never block the receipt */
      }
      doc.font("Helvetica-Oblique").fontSize(8).fillColor(emerald).text("Digitally Signed", 403, signY + 32);
      doc.font("Helvetica").fontSize(7.5).fillColor(slateLight).text("Authorized Signatory", 403, signY + 48);
      doc.text("Board of Trustees & Accounts Division", 403, signY + 58);

      // ── Footer Note ──
      doc
        .font("Helvetica-Oblique")
        .fontSize(7)
        .fillColor(slateLight)
        .text(
          "Thank you for being the beacon of hope for underprivileged families in rural Bihar. Together, we are transforming lives.",
          45,
          775,
          { align: "center", width: 505 }
        );

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}


// ─────────────────────────────────────────────────────────────────────────────
// Donor Acknowledgement Card (emailed with the receipt)
// ─────────────────────────────────────────────────────────────────────────────

export interface AcknowledgementCardData {
  donorName: string;
  amount: number;
  purpose: string;
  certificateNo: string;
  donationRef?: string;
  createdAt?: string | Date;
}

/** Same thresholds as the website's donor recognition levels. */
export function donorRecognitionLevel(amount: number): string {
  if (amount >= 50000) return "Platinum Donor";
  if (amount >= 20000) return "Gold Donor";
  if (amount >= 5000) return "Silver Donor";
  return "General Donor";
}

export async function generateAcknowledgementCardPdfBuffer(data: AcknowledgementCardData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    try {
      const level = donorRecognitionLevel(Number(data.amount));
      const doc = new PDFDocument({
        size: "A4",
        layout: "landscape",
        margin: 0,
        info: {
          Title: `${level} — Donor Acknowledgement Card`,
          Author: "ISLAH Welfare Foundation",
        },
      });
      const chunks: Buffer[] = [];
      doc.on("data", (chunk: Buffer) => chunks.push(chunk));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", (err: Error) => reject(err));

      const W = doc.page.width;
      const H = doc.page.height;
      const navy = "#071527";
      const orange = "#f97316";
      const green = "#004724";
      const muted = "#64748b";
      const date = new Date(data.createdAt || Date.now()).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "long",
        year: "numeric",
      });

      doc.rect(0, 0, W, H).fill("#ffffff");
      doc.lineWidth(6).strokeColor(navy).rect(22, 22, W - 44, H - 44).stroke();
      doc.lineWidth(1.2).strokeColor(orange).rect(34, 34, W - 68, H - 68).stroke();

      const box = { x: 80, width: W - 160 };
      doc.font("Helvetica-Bold").fontSize(11).fillColor(orange)
        .text("ISLAH WELFARE FOUNDATION", box.x, 78, { ...box, align: "center", characterSpacing: 2 });
      doc.font("Helvetica-Bold").fontSize(34).fillColor(navy)
        .text("Certificate of Appreciation", box.x, 108, { ...box, align: "center" });
      doc.font("Helvetica").fontSize(12).fillColor(muted)
        .text(`Donor Acknowledgement Card  ·  ${level}`, box.x, 152, { ...box, align: "center" });

      doc.font("Helvetica").fontSize(13).fillColor(muted)
        .text("This acknowledgement is gratefully presented to", box.x, 210, { ...box, align: "center" });
      doc.font("Helvetica-BoldOblique").fontSize(30).fillColor(green)
        .text(data.donorName || "Valued Supporter", box.x, 236, { ...box, align: "center" });

      const amount = `Rs. ${Number(data.amount).toLocaleString("en-IN")}`;
      doc.font("Helvetica").fontSize(13).fillColor("#1e293b")
        .text(
          `in recognition of a generous contribution of ${amount} towards ${data.purpose || "ISLAH's programmes"}, ` +
            "standing with communities working towards opportunity, dignity and sustainable development.",
          box.x + 40,
          292,
          { width: box.width - 80, align: "center", lineGap: 4 }
        );

      const footY = H - 150;

      // Authorised signatory (right, above the footer row)
      const signCx = W - 200;
      try {
        doc.image(STAMP_PNG, signCx - 172, footY - 104, { width: 84, height: 84 });
        const sigH = 36;
        const sigW = sigH * SIGNATURE_RATIO;
        doc.image(SIGNATURE_PNG, signCx - sigW / 2, footY - 88, { width: sigW, height: sigH });
      } catch {
        /* never block the card */
      }
      doc.lineWidth(0.8).strokeColor(muted).moveTo(signCx - 80, footY - 50).lineTo(signCx + 80, footY - 50).stroke();
      doc.font("Helvetica").fontSize(9).fillColor(muted)
        .text("Authorised Signatory", signCx - 90, footY - 44, { width: 180, align: "center" });
      doc.font("Helvetica-Bold").fontSize(9).fillColor(navy)
        .text("ISLAH Welfare Foundation", signCx - 90, footY - 32, { width: 180, align: "center" });

      doc.font("Helvetica").fontSize(9).fillColor(muted);
      doc.text("Date of Donation", 110, footY);
      doc.text("Certificate No.", W / 2 - 90, footY, { width: 180, align: "center" });
      doc.text("Donation Reference", W - 290, footY, { width: 180, align: "right" });
      doc.font("Helvetica-Bold").fontSize(11).fillColor(navy);
      doc.text(date, 110, footY + 14);
      doc.text(data.certificateNo, W / 2 - 90, footY + 14, { width: 180, align: "center" });
      doc.text(data.donationRef || "—", W - 290, footY + 14, { width: 180, align: "right" });

      doc.font("Helvetica").fontSize(8.5).fillColor(muted)
        .text(
          "This card acknowledges your support and is not a tax document. Please refer to your donation receipt for transaction details.",
          box.x,
          H - 78,
          { ...box, align: "center" }
        );

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}
