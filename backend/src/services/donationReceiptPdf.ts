import PDFDocument from "pdfkit";
import { LOGO_PNG, LOGO_RATIO } from "../assets/logo.js";
import { SIGNATURE_PNG, SIGNATURE_RATIO } from "../assets/signature.js";
import { STAMP_PNG } from "../assets/stamp.js";
import { getOrgProfile, type OrgProfile } from "./orgProfile.js";

/**
 * The donation receipt that is emailed and downloaded from the CMS. There are two: one for donors who asked for
 * tax-deduction (80G) documentation and a general one for everybody else. The website draws the same two
 * receipts in client/src/components/documents/donationReceipt.ts: change the wording in both.
 */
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
  /** The donor asked for tax-deduction documentation. */
  taxExemption?: boolean;
  createdAt?: string | Date;
}

const ONES = [
  "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen",
  "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function words(n: number): string {
  if (n < 20) return ONES[n];
  if (n < 100) return [TENS[Math.floor(n / 10)], ONES[n % 10]].filter(Boolean).join(" ");
  const [size, name] = n < 1000 ? [100, "Hundred"] : n < 100_000 ? [1000, "Thousand"] : n < 10_000_000 ? [100_000, "Lakh"] : [10_000_000, "Crore"];
  return [words(Math.floor(n / Number(size))), name, words(n % Number(size))].filter(Boolean).join(" ");
}
const amountInWords = (amount: number) => `Rupees ${words(Math.round(amount)) || "Zero"} Only`;

/** One line, without repeating a city or state that the donor already wrote in the address. */
export function addressLine(d: { address?: string; city?: string; state?: string; pincode?: string }): string {
  const parts = [d.address?.trim()].filter(Boolean) as string[];
  for (const part of [d.city, d.state, /^0*$/.test(d.pincode || "") ? "" : d.pincode]) {
    if (part && !parts.join(", ").toLowerCase().includes(part.trim().toLowerCase())) parts.push(part.trim());
  }
  return parts.join(", ") || "India";
}

const phoneLine = (phone = "") => (/^\d{10}$/.test(phone.trim()) ? `+91 ${phone.trim()}` : phone.trim());

function receiptModel(d: ReceiptPdfData, org: OrgProfile) {
  const tax = Boolean(d.taxExemption);
  const paid = d.createdAt ? new Date(d.createdAt) : new Date();
  const part = (o: Intl.DateTimeFormatOptions) => paid.toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata", ...o });
  const year = Number(part({ year: "numeric" })) - (Number(part({ month: "numeric" })) < 4 ? 1 : 0);
  const reference = d.transactionId || "-";
  const once = !d.frequency || /^one[\s-]?time$/i.test(d.frequency);
  const rows = (...list: [string, string][]) => list;
  return {
    subtitle: tax ? "TAX-DEDUCTION DOCUMENTATION" : "NON-TAX DEDUCTED DOCUMENTATION",
    request: `Tax-documentation request: ${tax ? "YES" : "NO"}`,
    left: rows(
      ["Receipt No.", d.receiptNo],
      ["Donation Date", part({ day: "numeric", month: "long", year: "numeric" })],
      ["Financial Year", `${year}-${String((year + 1) % 100).padStart(2, "0")}`]
    ),
    right: rows(
      ["Payment Status", "Successful"],
      ["Donation Record", tax ? "ELIGIBLE / REQUESTED" : "GENERAL DONATION"],
      [tax ? "Payment Reference" : "Reference ID", reference]
    ),
    sections: [
      {
        title: "DONEE / ORGANISATION DETAILS",
        rows: rows(
          ["Name of Donee", org.name.toUpperCase()],
          ["PAN of Donee", org.pan],
          [
            "Approval / Registration No.",
            tax
              ? `${org.approval80G} (Section ${org.approval80GSection}, formerly 80G)\n${org.reg12AB} (Section ${org.reg12ABSection}, formerly 12A)`
              : `${org.reg12AB} (Section ${org.reg12ABSection})`,
          ],
          ["Registered Address", org.registeredAddress],
          ["Admin Address", org.adminOffice]
        ),
      },
      {
        title: "DONOR DETAILS",
        rows: rows(
          ["Donor Name", d.donorName],
          ["PAN / Donor ID", tax && d.pan ? d.pan.toUpperCase() : "Not provided"],
          ["Address", addressLine(d)],
          ["Email / Mobile", [d.email, phoneLine(d.phone)].filter(Boolean).join(" / ")],
          [
            "Donor Tax-Documentation Request",
            tax ? "YES — donor selected tax-deduction documentation" : "NO — donor did not select tax-deduction documentation",
          ]
        ),
      },
      {
        title: "DONATION DETAILS",
        rows: rows(
          ["Donation Amount", `Rs. ${Math.round(d.amount).toLocaleString("en-IN")}/-`],
          ["Amount in Words", amountInWords(d.amount)],
          [tax ? "Mode of Payment" : "Payment Mode", d.paymentMode || "Online"],
          ["Transaction / Reference ID", reference],
          ["Donation Type", once ? "One-time donation" : `${d.frequency} donation`],
          ["Donation Purpose", d.financialType],
          [
            "Eligible Deduction Classification",
            tax
              ? "Subject to eligibility verification and statutory reporting"
              : "Not applicable — no tax-deduction documentation requested",
          ]
        ),
      },
    ],
    notice: tax
      ? {
          title: "TAX-DEDUCTION ELIGIBILITY — SUBJECT TO LAW AND STATUTORY REPORTING",
          subtitle: "",
          body: "This receipt records the donation and the donor's request for tax-deduction documentation. The actual tax deduction is available only to the extent permitted by the Income-tax Act, 2025, applicable rules, the Foundation's valid approval/registration, the nature and mode of the donation, statutory reporting, and the donor's own tax position.",
        }
      : {
          title: "GENERAL DONATION ACKNOWLEDGEMENT",
          subtitle: "Donor Tax-Documentation Request: NO",
          body: "This receipt acknowledges the donation received by ISLAH Welfare Foundation. The donor has not requested tax-deduction documentation. Accordingly, this receipt does not certify or represent entitlement to any income-tax deduction.",
        },
    commitment: tax
      ? "For Tax Year 2026–27 onward, eligible reporting entities use Form 113 to report qualifying donations and Form 114 is the official donor certificate generated after the filing."
      : "Your contribution is received with gratitude and responsibility. ISLAH Welfare Foundation is committed to appropriate standards of transparency, accountability and responsible stewardship.",
    emphasis: tax ? "This ISLAH receipt is not a substitute for Form 114." : "",
    important: tax
      ? "Do not treat this receipt as a guarantee of tax deduction. The donor should retain the receipt and the official Form 114 where applicable. The deduction must be claimed in accordance with the applicable law and the donor's eligibility."
      : "This is an acknowledgement of donation only. No tax-deduction documentation was requested by the donor. This receipt is not Form 114 and does not certify entitlement to a deduction under the Income-tax Act, 2025 or any other law.",
  };
}

const BLUE = "#1f4e79", GOLD = "#b8860b", GREEN = "#2e7d32", TEXT = "#212529", MUTED = "#5c6673", LINE = "#d0d6de";
/** Page border and content edges, in points on A4 (595 × 842). */
const LEFT = 34, RIGHT = 561, X0 = 45, X1 = 550, WIDTH = X1 - X0, TOP = 30;

export async function generateReceiptPdfBuffer(data: ReceiptPdfData): Promise<Buffer> {
  // Legal and contact details from the CMS (Organisation & Documents).
  const org = await getOrgProfile();
  const m = receiptModel(data, org);
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: "A4",
        margin: 0,
        info: { Title: `ISLAH Donation Receipt ${data.receiptNo}`, Author: org.name, Subject: m.subtitle },
      });
      const chunks: Buffer[] = [];
      doc.on("data", (chunk) => chunks.push(chunk));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", reject);

      const font = (size: number, bold = false, color = TEXT) =>
        doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(size).fillColor(color);
      const picture = (draw: () => void) => {
        try {
          draw();
        } catch {
          /* a picture never blocks the receipt */
        }
      };

      // Header
      picture(() => doc.image(LOGO_PNG, X0 + 3, TOP + 9, { width: 64 * LOGO_RATIO, height: 64 }));
      font(13, true, BLUE).text(org.name.toUpperCase(), X0 + 68, TOP + 16, { lineBreak: false });
      font(10.5, false, MUTED).text(org.tagline, X0 + 68, TOP + 34, { lineBreak: false });
      font(12, true, BLUE).text("DONATION RECEIPT", X0, TOP + 12, { width: WIDTH, align: "right" });
      font(11, true, GREEN).text(m.subtitle, X0, TOP + 29, { width: WIDTH, align: "right" });
      font(11, true, GOLD).text(m.request, X0, TOP + 46, { width: WIDTH, align: "right" });
      doc.moveTo(X0, TOP + 80).lineTo(X1, TOP + 80).lineWidth(1.7).strokeColor(GOLD).stroke();

      // Receipt number, date, status
      let y = TOP + 88;
      doc.rect(X0, y, WIDTH, 52).lineWidth(0.5).fillAndStroke("#eef3f8", LINE);
      for (const [list, x] of [[m.left, X0 + 6], [m.right, X0 + WIDTH / 2 + 6]] as const) {
        list.forEach(([label, value], i) => {
          font(9, false, MUTED).text(label, x, y + 7 + i * 14.5, { lineBreak: false });
          font(9).text(value, x + 88, y + 7 + i * 14.5, { width: WIDTH / 2 - 98, height: 11, ellipsis: true });
        });
      }
      y += 52;

      // Tables
      const split = X0 + WIDTH / 2 - 40;
      const valueW = X1 - split - 12;
      const rowHeight = (value: string, size: number) =>
        Math.max(size + 6, font(size).heightOfString(value || "-", { width: valueW }) + 5.5);
      const tables = (size: number) => m.sections.flatMap((s) => s.rows).reduce((sum, [, value]) => sum + rowHeight(value, size), 0);
      // Smaller tables when the receipt would not fit on the page (a very long address, say).
      const size = tables(9) > 300 ? 8 : 9;
      for (const section of m.sections) {
        y += 9;
        font(9.5, true, GOLD).text(section.title, X0, y, { lineBreak: false });
        y += 13;
        for (const [label, value] of section.rows) {
          const h = rowHeight(value, size);
          doc.lineWidth(0.5).strokeColor(LINE).rect(X0, y, split - X0, h).stroke().rect(split, y, X1 - split, h).stroke();
          font(size, true, BLUE).text(label, X0 + 6, y + 4, { lineBreak: false });
          font(size).text(value || "-", split + 6, y + 4, { width: valueW });
          y += h;
        }
      }

      // Notice
      y += 10;
      const inner = WIDTH - 16;
      const noticeH = 19 + (m.notice.subtitle ? 12 : 0) + font(9).heightOfString(m.notice.body, { width: inner, lineGap: 1.5 }) + 5;
      doc.rect(X0, y, WIDTH, noticeH).lineWidth(1).fillAndStroke("#f1f8f1", GREEN);
      font(9, true, GREEN).text(m.notice.title, X0, y + 6, { width: WIDTH, align: "center" });
      if (m.notice.subtitle) font(9, true, BLUE).text(m.notice.subtitle, X0, y + 18, { width: WIDTH, align: "center" });
      font(9).text(m.notice.body, X0 + 8, y + (m.notice.subtitle ? 31 : 19), { width: inner, lineGap: 1.5 });
      y += noticeH + 8;

      // Commitment
      font(9.5, true, GOLD).text("OUR COMMITMENT", X0, y, { width: WIDTH, align: "center" });
      font(9).text(m.commitment, X0, y + 14, { width: WIDTH, lineGap: 1.5 });
      if (m.emphasis) font(9, true, BLUE).text(m.emphasis, X0, doc.y, { width: WIDTH });
      y = doc.y + 8;

      // Thanks, stamp and signature
      font(9.5, true, BLUE).text("Thank you for turning resources into possibilities.", X0 + 6, y, { lineBreak: false });
      font(9).text("Your support strengthens ISLAH's community initiatives.", X0 + 6, y + 14, { lineBreak: false });
      const line = y + 32;
      picture(() => doc.image(STAMP_PNG, X1 - 200, line - 34, { width: 56, height: 56 }));
      picture(() => doc.image(SIGNATURE_PNG, X1 - 74 - (30 * SIGNATURE_RATIO) / 2, line - 31, { width: 30 * SIGNATURE_RATIO, height: 30 }));
      doc.moveTo(X1 - 137, line).lineTo(X1 - 10, line).lineWidth(0.8).strokeColor(MUTED).stroke();
      font(9.5, true).text("Authorised Signatory", X0, line + 4, { width: WIDTH - 10, align: "right" });
      font(9.5, true).text("ISLAH Welfare Foundation", X0, line + 16, { width: WIDTH - 10, align: "right" });
      y = line + 36;

      // Important
      const lead = "IMPORTANT: ";
      const importantH = font(9).heightOfString(`${lead}  ${m.important}`, { width: inner, lineGap: 1.5 }) + 10;
      doc.rect(X0, y, WIDTH, importantH).lineWidth(0.5).fillAndStroke("#eeeeee", LINE);
      font(9, true).text(lead, X0 + 8, y + 6, { width: inner, lineGap: 1.5, continued: true });
      font(9).text(m.important, { width: inner, lineGap: 1.5 });
      y += importantH + 10;

      // Footer and page border
      font(9, true).text([org.tagline, org.phone, org.receiptEmail, org.website].join("   •   "), X0, y, { width: WIDTH, align: "center" });
      doc.rect(LEFT, TOP, RIGHT - LEFT, y + 18 - TOP).lineWidth(1.4).strokeColor(BLUE).stroke();
      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}
