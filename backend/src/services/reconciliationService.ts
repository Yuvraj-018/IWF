import { Types } from "mongoose";
import { BankStatement, BankStatementLine, IBankStatement, IBankStatementLine } from "../models/BankStatement.js";
import { LedgerEntry, ILedgerEntry } from "../models/LedgerEntry.js";
import { Donation } from "../models/Donation.js";
import { Expense } from "../models/Expense.js";
import { Settlement } from "../models/Settlement.js";
import { Verification } from "../models/Verification.js";
import { findSettlementFor, matchSettlement, unmatchSettlement } from "./settlementService.js";
import {
  getNextReceiptNo,
  getNextTransactionNo,
  getCurrentFinancialYear,
  financialYearOf,
  monthKeyOf,
} from "../utils/idGenerator.js";
import { inferIncomeHead, isIncomeHead, isOffice, normalizeWorkArea } from "../config/financeTaxonomy.js";
import { escapeRegex } from "../utils/escapeRegex.js";

/** A match the user asked for that would make the books wrong; the message is shown to them. */
export class MatchError extends Error {}

/**
 * A bank reference long enough to identify one payment, as a search pattern. Short ones ("1", "NEFT")
 * would fit many entries, so they are left to the amount and date rule.
 */
function usableReference(reference?: string): RegExp | null {
  const clean = String(reference || "").trim();
  return clean.length >= 6 && /\d/.test(clean) ? new RegExp(escapeRegex(clean), "i") : null;
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** A cheque can be paid in for three months after its date. */
const CHEQUE_DAYS = 92;

/** Whether the bank line names this cheque: the same number, with or without the zeros in front. */
function namesCheque(line: Pick<IBankStatementLine, "reference" | "narration">, reference?: string): boolean {
  const number = String(reference || "").replace(/\D/g, "").replace(/^0+/, "");
  if (!number) return false;
  const shown = `${line.reference || ""} ${line.narration || ""}`.match(/\d+/g) || [];
  return shown.some((n) => n.replace(/^0+/, "") === number && (n.length >= 6 || number.length >= 4));
}

/** Cheques of the bank line's amount that were given in the three months before it and have not cleared. */
async function openCheques(line: IBankStatementLine) {
  const entries = await LedgerEntry.find({
    direction: "debit",
    type: "expense",
    sourceType: "expense",
    amountPaise: line.debitPaise,
    paymentMethod: /cheque/i,
    "reconciliation.status": "unreconciled",
    effectiveDate: { $gte: new Date(line.date.getTime() - CHEQUE_DAYS * DAY_MS), $lte: new Date(line.date.getTime() + 5 * DAY_MS) },
  })
    .sort({ effectiveDate: 1 })
    .limit(20);
  if (!entries.length) return [];
  const vouchers = await Expense.find({ _id: { $in: entries.map((e) => e.sourceId) } }).select("payment.reference").lean();
  const numbers = new Map(vouchers.map((v) => [String(v._id), v.payment?.reference]));
  return entries.map((entry) => ({ entry, number: numbers.get(String(entry.sourceId)) }));
}

/**
 * Updates a ledger entry's reconciliation block and mirrors it onto the source expense
 * (Expense.reconciledAt and the bank's own date), so the expense register can show paid vs reconciled.
 */
async function markLedgerReconciled(ledgerId: Types.ObjectId | string, update: Record<string, unknown>, bankDate: Date) {
  const entry = await LedgerEntry.findByIdAndUpdate(ledgerId, update, { new: true })
    .select("sourceType sourceId")
    .lean();
  if (entry?.sourceType === "expense") {
    await Expense.updateOne({ _id: entry.sourceId }, { $set: { reconciledAt: new Date(), bankDate } });
  }
}

async function markLedgerUnreconciled(ledgerId: Types.ObjectId | string, update: Record<string, unknown>) {
  const entry = await LedgerEntry.findByIdAndUpdate(ledgerId, update, { new: true })
    .select("sourceType sourceId")
    .lean();
  if (entry?.sourceType === "expense") {
    await Expense.updateOne({ _id: entry.sourceId }, { $unset: { reconciledAt: "", bankDate: "" } });
  }
}

/**
 * Robust CSV line splitter that handles quoted commas and spaces
 */
export function parseCSVLine(text: string): string[] {
  const result: string[] = [];
  let cur = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (inQuotes && text[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (c === "," && !inQuotes) {
      result.push(cur.trim());
      cur = "";
    } else {
      cur += c;
    }
  }
  result.push(cur.trim());
  return result;
}

/**
 * Flexible Date parser supporting Indian and ISO date formats:
 * DD/MM/YYYY, DD-MM-YYYY, YYYY-MM-DD, DD MMM YYYY, etc.
 */
export function parseFlexibleDate(dateStr: string): Date {
  if (!dateStr) return new Date();
  const clean = dateStr.trim().replace(/['"]/g, "");

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = clean.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    const month = parseInt(dmyMatch[2], 10) - 1;
    const year = parseInt(dmyMatch[3], 10);
    return new Date(Date.UTC(year, month, day));
  }

  // YYYY-MM-DD
  const ymdMatch = clean.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (ymdMatch) {
    const year = parseInt(ymdMatch[1], 10);
    const month = parseInt(ymdMatch[2], 10) - 1;
    const day = parseInt(ymdMatch[3], 10);
    return new Date(Date.UTC(year, month, day));
  }

  const parsed = new Date(clean);
  return isNaN(parsed.getTime()) ? new Date() : parsed;
}

/**
 * Parse monetary amounts in INR (e.g., "1,50,000.00", "₹ 25,000", "-") into paise integer
 */
export function parseAmountToPaise(val: string | number | undefined): number {
  if (val === undefined || val === null) return 0;
  if (typeof val === "number") return Math.round(val * 100);

  const clean = String(val)
    .replace(/[₹,\s]/g, "")
    .replace(/[()]/g, "")
    .trim();

  if (!clean || clean === "-" || clean === "0.00") return 0;
  const num = parseFloat(clean);
  if (isNaN(num)) return 0;
  return Math.round(Math.abs(num) * 100);
}

/**
 * Extract transaction reference / UTR / Cheque number from narration or dedicated column
 */
export function extractReference(narration: string, explicitRef?: string): string | undefined {
  if (explicitRef && explicitRef.trim() && explicitRef.trim() !== "-") {
    return explicitRef.trim();
  }

  // 12-digit numeric RRN (common in UPI: e.g., UPI/P2A/512948291039/...)
  const rrnMatch = narration.match(/\b\d{12}\b/);
  if (rrnMatch) return rrnMatch[0];

  // UPI pattern with optional sub-types like P2A / P2M / REV
  const upiP2AMatch = narration.match(
    /(?:UPI|IMPS|NEFT|RTGS)[\/: -]+(?:P2A|P2M|REV|CR|DR)?[\/: -]*([A-Za-z0-9]{6,25})/i
  );
  if (upiP2AMatch && upiP2AMatch[1]) return upiP2AMatch[1].trim();

  const utrMatch = narration.match(/(?:UTR|REF|TXN|CHQ)[\/: #]+([A-Za-z0-9]+)/i);
  if (utrMatch && utrMatch[1]) return utrMatch[1].trim();

  return undefined;
}

export interface ParsedStatementResult {
  statement: IBankStatement;
  lines: IBankStatementLine[];
}

/**
 * Parses bank statement CSV text and persists statement & lines
 */
export async function parseAndSaveBankStatement({
  csvContent,
  bankAccountId,
  uploadedBy,
  fileUrl,
}: {
  csvContent: string;
  bankAccountId: string | Types.ObjectId;
  uploadedBy: string;
  fileUrl?: string;
}): Promise<ParsedStatementResult> {
  const rawLines = csvContent.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (rawLines.length < 2) {
    throw new Error("Bank statement CSV must contain at least a header row and one transaction line.");
  }

  // Detect header index
  let headerIndex = -1;
  let headers: string[] = [];

  for (let i = 0; i < Math.min(rawLines.length, 15); i++) {
    const cols = parseCSVLine(rawLines[i]).map((c) => c.toLowerCase().trim());
    const hasDate = cols.some((c) => c.includes("date") || c.includes("txn dt") || c.includes("tran date"));
    const hasNarration = cols.some(
      (c) =>
        c.includes("narration") ||
        c.includes("description") ||
        c.includes("particular") ||
        c.includes("remarks")
    );
    const hasAmount = cols.some(
      (c) =>
        c.includes("debit") ||
        c.includes("credit") ||
        c.includes("withdrawal") ||
        c.includes("deposit") ||
        c.includes("amount") ||
        c.split(/[\s()/-]+/).includes("cr") ||
        c.split(/[\s()/-]+/).includes("dr")
    );

    if (hasDate && (hasNarration || hasAmount)) {
      headerIndex = i;
      headers = cols;
      break;
    }
  }

  if (headerIndex === -1) {
    // Default fallback to first line
    headerIndex = 0;
    headers = parseCSVLine(rawLines[0]).map((c) => c.toLowerCase().trim());
  }

  // Column index identification
  const dateCol = headers.findIndex((c) => c.includes("date") || c.includes("txn dt") || c.includes("tran date"));
  const narrCol = headers.findIndex(
    (c) =>
      c.includes("narration") ||
      c.includes("description") ||
      c.includes("particular") ||
      c.includes("remarks")
  );
  const refCol = headers.findIndex(
    (c) =>
      c.includes("ref") ||
      c.includes("chq") ||
      c.includes("cheque") ||
      c.includes("utr") ||
      c.includes("reference")
  );
  const debitCol = headers.findIndex(
    (c) =>
      c.includes("debit") ||
      c.includes("withdrawal") ||
      c.split(/[\s()/-]+/).includes("dr")
  );
  const creditCol = headers.findIndex(
    (c) =>
      c.includes("credit") ||
      c.includes("deposit") ||
      c.split(/[\s()/-]+/).includes("cr")
  );
  const balCol = headers.findIndex((c) => c.includes("bal") || c.includes("balance"));

  const parsedItems: Array<{
    date: Date;
    narration: string;
    reference?: string;
    creditPaise: number;
    debitPaise: number;
    balancePaise?: number;
  }> = [];

  for (let i = headerIndex + 1; i < rawLines.length; i++) {
    const cols = parseCSVLine(rawLines[i]);
    if (cols.length < 2) continue;

    const dateStr = dateCol !== -1 ? cols[dateCol] : cols[0];
    const narration = narrCol !== -1 ? cols[narrCol] : cols[1] || "Bank Transaction";
    const explicitRef = refCol !== -1 ? cols[refCol] : undefined;

    const creditStr = creditCol !== -1 ? cols[creditCol] : "0";
    const debitStr = debitCol !== -1 ? cols[debitCol] : "0";
    const balStr = balCol !== -1 ? cols[balCol] : undefined;

    const creditPaise = parseAmountToPaise(creditStr);
    const debitPaise = parseAmountToPaise(debitStr);
    const balancePaise = balStr ? parseAmountToPaise(balStr) : undefined;

    // Skip rows with neither credit nor debit
    if (creditPaise === 0 && debitPaise === 0) continue;

    const date = parseFlexibleDate(dateStr);
    const reference = extractReference(narration, explicitRef);

    parsedItems.push({
      date,
      narration: narration.trim(),
      reference,
      creditPaise,
      debitPaise,
      balancePaise,
    });
  }

  if (parsedItems.length === 0) {
    throw new Error("No valid financial transaction rows could be parsed from the provided CSV.");
  }

  // Calculate overall statement date bounds
  const timestamps = parsedItems.map((p) => p.date.getTime());
  const periodFrom = new Date(Math.min(...timestamps));
  const periodTo = new Date(Math.max(...timestamps));

  // Create BankStatement document
  const statement = await BankStatement.create({
    bankAccountId,
    periodFrom,
    periodTo,
    uploadedBy,
    fileUrl,
    lineCount: parsedItems.length,
  });

  // Prepare statement line documents
  const lineDocs = parsedItems.map((item) => ({
    statementId: statement._id,
    date: item.date,
    narration: item.narration,
    reference: item.reference,
    creditPaise: item.creditPaise,
    debitPaise: item.debitPaise,
    balancePaise: item.balancePaise,
    matchStatus: "unmatched" as const,
  }));

  const createdLines = await BankStatementLine.insertMany(lineDocs);

  return {
    statement,
    lines: createdLines as unknown as IBankStatementLine[],
  };
}

/**
 * Intelligent Auto-Matching Engine
 * Scans unmatched lines in a statement (or all unmatched lines) and attempts
 * high-confidence matching against LedgerEntry, Donation, and Expense records.
 */
export async function runAutoMatching(statementId?: string): Promise<{
  matchedCount: number;
  suggestedCount: number;
  unmatchedCount: number;
}> {
  const query: any = { matchStatus: { $in: ["unmatched", "suggested"] } };
  if (statementId) query.statementId = statementId;

  const lines = await BankStatementLine.find(query);
  let matchedCount = 0;
  let suggestedCount = 0;

  for (const line of lines) {
    const lineDate = line.date;
    const windowStart = new Date(lineDate.getTime() - 5 * 24 * 60 * 60 * 1000);
    const windowEnd = new Date(lineDate.getTime() + 5 * 24 * 60 * 60 * 1000);

    if (line.creditPaise > 0) {
      // Razorpay pays many online donations in one transfer, so that is looked at first.
      const settlement = await findSettlementFor(line);
      if (settlement) {
        await matchSettlement(line, settlement, "auto_matcher");
        matchedCount++;
        continue;
      }

      // 1. Credit Match (Donations / Incomes)
      let matchedLedger: any = null;

      // Rule 1A: the bank reference is on the entry or its donation, and the amount is the same
      const reference = usableReference(line.reference);
      if (reference) {
        const sameMoney = { direction: "credit" as const, amountPaise: line.creditPaise, "reconciliation.status": "unreconciled" as const };
        matchedLedger = await LedgerEntry.findOne({ ...sameMoney, idempotencyKey: reference });

        if (!matchedLedger) {
          // Check donation transactionId / receiptNo
          const donation = await Donation.findOne({
            $or: [
              { transactionId: reference },
              { receiptNo: String(line.reference).trim().toUpperCase() },
            ],
          });
          if (donation) {
            matchedLedger = await LedgerEntry.findOne({
              ...sameMoney,
              sourceType: { $in: ["donation", "income"] },
              sourceId: donation._id,
            });
          }
        }
      }

      // Rule 1B: Exact amount + Date proximity (±5 days). Not for payments taken by Razorpay: they reach
      // the bank inside a settlement, so a cash deposit of the same amount is other money.
      if (!matchedLedger) {
        const candidateEntries = await LedgerEntry.find({
          direction: "credit",
          amountPaise: line.creditPaise,
          idempotencyKey: { $not: /^rzp_pay_/ },
          "reconciliation.status": "unreconciled",
          effectiveDate: { $gte: windowStart, $lte: windowEnd },
        }).limit(2);

        if (candidateEntries.length === 1) {
          matchedLedger = candidateEntries[0];
        } else if (candidateEntries.length > 1) {
          // Ambiguous: mark as suggested
          line.matchStatus = "suggested";
          line.matchedLedgerEntryId = candidateEntries[0]._id as Types.ObjectId;
          line.notes = `Multiple potential candidates for ₹${(line.creditPaise / 100).toLocaleString("en-IN")}`;
          await line.save();
          suggestedCount++;
          continue;
        }
      }

      if (matchedLedger) {
        line.matchStatus = "matched";
        line.matchedLedgerEntryId = matchedLedger._id;
        line.notes = `Auto-matched to ${matchedLedger.entryNo}`;
        await line.save();

        // Update ledger entry reconciliation sub-document
        await markLedgerReconciled(matchedLedger._id, {
          "reconciliation.status": "reconciled",
          "reconciliation.bankLineId": line._id,
          "reconciliation.at": new Date(),
          "reconciliation.by": "auto_matcher",
        }, line.date);

        matchedCount++;
        continue;
      }
    } else if (line.debitPaise > 0) {
      // 2. Debit Match (Expenses / Disbursements)
      let matchedLedger: any = null;

      // Rule 2A: Reference / UTR match in Expense record
      const reference = usableReference(line.reference);
      if (reference) {
        const expense = await Expense.findOne({ "payment.reference": reference });
        if (expense) {
          matchedLedger = await LedgerEntry.findOne({
            direction: "debit",
            amountPaise: line.debitPaise,
            "reconciliation.status": "unreconciled",
            sourceType: "expense",
            sourceId: expense._id,
          });
        }
      }

      // Rule 2B: the cheque number is on the bank line. A cheque may clear weeks after it was given.
      const cheques = matchedLedger ? [] : await openCheques(line);
      if (!matchedLedger) matchedLedger = cheques.find((c) => namesCheque(line, c.number))?.entry;

      // Rule 2C: Amount + Date proximity (±5 days)
      if (!matchedLedger) {
        const candidateEntries = await LedgerEntry.find({
          direction: "debit",
          type: "expense",
          amountPaise: line.debitPaise,
          "reconciliation.status": "unreconciled",
          effectiveDate: { $gte: windowStart, $lte: windowEnd },
        }).limit(2);

        if (candidateEntries.length === 1) {
          matchedLedger = candidateEntries[0];
        } else if (candidateEntries.length > 1) {
          line.matchStatus = "suggested";
          line.matchedLedgerEntryId = candidateEntries[0]._id as Types.ObjectId;
          line.notes = `Multiple expense candidates for ₹${(line.debitPaise / 100).toLocaleString("en-IN")}`;
          await line.save();
          suggestedCount++;
          continue;
        }
      }

      // Rule 2D: only the amount fits an older cheque, so a person confirms it.
      if (!matchedLedger && cheques.length) {
        line.matchStatus = "suggested";
        line.matchedLedgerEntryId = cheques[0].entry._id as Types.ObjectId;
        line.notes = `Same amount as cheque ${cheques.map((c) => c.number).filter(Boolean).join(", ")}, not cleared yet. Check the number, then match it.`;
        await line.save();
        suggestedCount++;
        continue;
      }

      if (matchedLedger) {
        line.matchStatus = "matched";
        line.matchedLedgerEntryId = matchedLedger._id;
        line.notes = `Auto-matched to ${matchedLedger.entryNo}`;
        await line.save();

        await markLedgerReconciled(matchedLedger._id, {
          "reconciliation.status": "reconciled",
          "reconciliation.bankLineId": line._id,
          "reconciliation.at": new Date(),
          "reconciliation.by": "auto_matcher",
        }, line.date);

        matchedCount++;
        continue;
      }
    }
  }

  const remainingUnmatched = await BankStatementLine.countDocuments({
    ...(statementId ? { statementId } : {}),
    matchStatus: "unmatched",
  });

  return {
    matchedCount,
    suggestedCount,
    unmatchedCount: remainingUnmatched,
  };
}

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN")}`;
/** Differences up to ₹1 count as the same amount. */
const SAME_PAISE = 100;

/**
 * Links a bank line with a ledger entry. One line may cover several entries (two cheques paid in together):
 * it stays "partial" until they add up. An entry that is larger than what the bank shows needs a note.
 */
export async function confirmLineMatch({
  lineId,
  ledgerEntryId,
  adminUser = "admin",
  note = "",
}: {
  lineId: string | Types.ObjectId;
  ledgerEntryId: string | Types.ObjectId;
  adminUser?: string;
  note?: string;
}): Promise<IBankStatementLine> {
  const line = await BankStatementLine.findById(lineId);
  if (!line) throw new Error("Bank statement line not found");

  const ledgerEntry = await LedgerEntry.findById(ledgerEntryId);
  if (!ledgerEntry) throw new Error("Ledger entry not found");

  if (ledgerEntry.direction !== (line.creditPaise > 0 ? "credit" : "debit")) {
    throw new MatchError("Money received can only be matched with income, and money paid with an expense.");
  }
  const usedBy = ledgerEntry.reconciliation?.bankLineId;
  if (ledgerEntry.reconciliation?.status === "reconciled" && usedBy && String(usedBy) !== String(line._id)) {
    throw new MatchError(`${ledgerEntry.entryNo} is already matched with another bank line. Unmatch that one first.`);
  }

  if (line.settlementId || line.matchStatus === "matched") {
    throw new MatchError("This bank line is already matched. Unmatch it first.");
  }

  const targetPaise = line.creditPaise > 0 ? line.creditPaise : line.debitPaise;
  const before = line.matchStatus === "partial" ? line.matchedEntryIds || [] : [];
  if (before.some((id) => String(id) === String(ledgerEntry._id))) {
    throw new MatchError(`${ledgerEntry.entryNo} is already part of this bank line.`);
  }
  const matchedPaise = (before.length ? line.matchedPaise || 0 : 0) + ledgerEntry.amountPaise;
  const over = matchedPaise - targetPaise;
  if (over > SAME_PAISE && !note) {
    throw new MatchError(`The entry is ${rupees(over)} more than the bank line. Write a note saying why (for example bank charges), then match it.`);
  }

  const done = over >= -SAME_PAISE;
  line.matchStatus = done ? "matched" : "partial";
  line.matchedLedgerEntryId = ledgerEntry._id as Types.ObjectId;
  line.matchedEntryIds = [...before, ledgerEntry._id as Types.ObjectId];
  line.matchedPaise = matchedPaise;
  line.reviewedBy = adminUser;
  line.reviewedAt = new Date();
  line.notes = note || (done ? `Manually confirmed by ${adminUser}` : `${rupees(-over)} still to be matched`);
  await line.save();

  await markLedgerReconciled(ledgerEntry._id, {
    "reconciliation.status": "reconciled",
    "reconciliation.bankLineId": line._id,
    "reconciliation.at": new Date(),
    "reconciliation.by": adminUser,
  }, line.date);

  return line;
}

/**
 * Unmatch an existing reconciled statement line
 */
export async function unmatchLine({
  lineId,
  adminUser = "admin",
}: {
  lineId: string | Types.ObjectId;
  adminUser?: string;
}): Promise<IBankStatementLine> {
  const line = await BankStatementLine.findById(lineId);
  if (!line) throw new Error("Bank statement line not found");

  await unmatchSettlement(line);
  const matched = line.matchedEntryIds?.length ? line.matchedEntryIds : line.matchedLedgerEntryId ? [line.matchedLedgerEntryId] : [];
  // A suggestion was never a match: the entry may belong to another bank line by now.
  for (const id of ["matched", "partial"].includes(line.matchStatus) ? matched : []) {
    await markLedgerUnreconciled(id, {
      "reconciliation.status": "unreconciled",
      $unset: {
        "reconciliation.bankLineId": "",
        "reconciliation.at": "",
        "reconciliation.by": "",
      },
    });
  }

  line.matchStatus = "unmatched";
  line.matchedLedgerEntryId = undefined;
  line.matchedEntryIds = undefined;
  line.matchedPaise = undefined;
  line.reviewedBy = adminUser;
  line.reviewedAt = new Date();
  line.notes = `Unmatched by ${adminUser}`;
  await line.save();

  return line;
}

/** Marks a bank line as being looked into, with a note for the next person. */
export async function setLineUnderReview({ lineId, note, adminUser }: { lineId: string; note: string; adminUser: string }) {
  const line = await BankStatementLine.findOneAndUpdate(
    { _id: lineId, matchStatus: { $in: ["unmatched", "suggested", "review"] } },
    { $set: { matchStatus: "review", notes: note.slice(0, 500), reviewedBy: adminUser, reviewedAt: new Date() } },
    { new: true }
  );
  if (!line) throw new MatchError("Only a bank line that is not matched yet can be put under review.");
  return line;
}

/** Staff chose the settlement themselves. */
export async function confirmSettlementMatch({ lineId, settlementId, adminUser }: { lineId: string; settlementId: string; adminUser: string }) {
  const [line, settlement] = await Promise.all([BankStatementLine.findById(lineId), Settlement.findById(settlementId)]);
  if (!line || !settlement) throw new MatchError("The bank line or the settlement was not found.");
  if (["matched", "partial"].includes(line.matchStatus)) throw new MatchError("This bank line is already matched. Unmatch it first.");
  if (Math.abs(line.creditPaise - settlement.amountPaise) > SAME_PAISE) {
    throw new MatchError(`The settlement is ${rupees(settlement.amountPaise)}, but the bank line is ${rupees(line.creditPaise)}.`);
  }
  if (settlement.bankLineId && String(settlement.bankLineId) !== String(line._id)) {
    throw new MatchError("This settlement is already matched with another bank line. Unmatch that one first.");
  }
  await matchSettlement(line, settlement, adminUser);
  return line;
}

/**
 * Convert an unmatched bank credit directly into a recorded verified donation
 * (For direct donor bank deposits that were never entered through the website)
 */
export async function recordDirectIncomeFromLine({
  lineId,
  donorName,
  donorType = "Individual",
  email,
  phone,
  pan,
  workAreaId = "GEN",
  financialType = "Direct Bank Donation",
  incomeHead,
  office,
  taxExemption = true,
  adminUser = "superadmin",
}: {
  lineId: string | Types.ObjectId;
  donorName: string;
  donorType?: "Individual" | "Corporate";
  email?: string;
  phone?: string;
  pan?: string;
  workAreaId?: string;
  financialType?: string;
  incomeHead?: string;
  office?: string;
  taxExemption?: boolean;
  adminUser?: string;
}): Promise<{ donation: any; ledgerEntry: any; line: IBankStatementLine }> {
  const line = await BankStatementLine.findById(lineId);
  if (!line) throw new Error("Bank statement line not found");
  if (line.creditPaise <= 0) throw new Error("Only credit statement lines can be recorded as direct income");
  if (["matched", "partial"].includes(line.matchStatus)) {
    throw new MatchError("This bank line is already matched, so it cannot be recorded as new income too.");
  }

  const currentYear = new Date().getFullYear();
  const receiptNo = await getNextReceiptNo(currentYear);
  const certificateNo = `CERT-${currentYear}-${receiptNo.replace(/\D/g, "").slice(-5)}`;
  const amountRupees = line.creditPaise / 100;

  const donation = new Donation({
    receiptNo,
    certificateNo,
    transactionId: line.reference || `BNK-${line._id.toString().slice(-8)}`,
    donorName: donorName.trim(),
    donorType,
    // Stand-ins that realEmail/realPhone recognise, so these donors are never taken for one person.
    email: String(email || "").trim().toLowerCase() || "offline-donor@islahwelfare.org",
    phone: String(phone || "").trim() || "0000000000",
    financialType,
    amount: amountRupees,
    amountPaise: line.creditPaise,
    grossPaise: line.creditPaise,
    feePaise: 0,
    netPaise: line.creditPaise,
    workAreaId: normalizeWorkArea(workAreaId),
    incomeHead: incomeHead && isIncomeHead(incomeHead) ? incomeHead : inferIncomeHead({ donorType, financialType }),
    office: office && isOffice(office) ? office : undefined,
    receivedDate: line.date,
    source: "bank_transfer",
    taxExemption: Boolean(taxExemption),
    pan: pan ? pan.toUpperCase() : undefined,
    paymentMode: "Bank Transfer",
    paymentStatus: "Success",
    // Bank credit is itself the verification, so no maker-checker step; consent is never assumed.
    websiteConsent: "No",
    isPublicConsent: false,
    notes: `Direct bank credit reconciled from line: ${line.narration}`,
  });

  await donation.save();

  // Create Reconciled Dual-entry Ledger Entry, booked in the FY of the bank credit
  const fy = financialYearOf(line.date);
  const txnNo = await getNextTransactionNo(currentYear);
  const now = new Date();
  const month = monthKeyOf(line.date);

  const ledgerEntry = await LedgerEntry.create({
    entryNo: txnNo,
    effectiveDate: line.date,
    postedAt: now,
    fy,
    month,
    direction: "credit",
    amountPaise: line.creditPaise,
    type: "manual_income",
    head: donation.incomeHead || financialType,
    sourceType: "income",
    sourceId: donation._id,
    workAreaId: donation.workAreaId,
    fundType: "general",
    paymentMethod: "Bank Transfer",
    reconciliation: {
      status: "reconciled",
      bankLineId: line._id as Types.ObjectId,
      at: now,
      by: adminUser,
    },
    idempotencyKey: `direct_stmt_${line._id}`,
    createdBy: adminUser,
  });

  // Create 80G verification record
  await Verification.findOneAndUpdate(
    { documentNo: receiptNo },
    {
      documentNo: receiptNo,
      documentType: "donation_receipt",
      title: `80G Donation Receipt - ${financialType}`,
      issuedTo: donorName.trim(),
      issueDate: line.date,
      status: "Verified",
      details: {
        amount: amountRupees,
        financialType,
        receiptNo,
        pan: pan ? pan.toUpperCase() : undefined,
        paymentMode: "Bank Transfer",
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  // Mark statement line as matched
  line.matchStatus = "matched";
  line.matchedLedgerEntryId = ledgerEntry._id as Types.ObjectId;
  line.notes = `Direct income recorded by ${adminUser}: ${receiptNo}`;
  await line.save();

  return { donation, ledgerEntry, line };
}

/**
 * Search candidates for an unmatched statement line
 */
export async function findCandidatesForLine(lineId: string | Types.ObjectId): Promise<any[]> {
  const line = await BankStatementLine.findById(lineId);
  if (!line) return [];

  const targetPaise = line.creditPaise > 0 ? line.creditPaise : line.debitPaise;
  const direction = line.creditPaise > 0 ? "credit" : "debit";
  const windowStart = new Date(line.date.getTime() - 15 * 24 * 60 * 60 * 1000);
  const windowEnd = new Date(line.date.getTime() + 15 * 24 * 60 * 60 * 1000);

  // Payments taken by Razorpay are not offered: they reach the bank inside a settlement, listed below.
  const query: any = {
    direction,
    effectiveDate: { $gte: windowStart, $lte: windowEnd },
    idempotencyKey: { $not: /^rzp_pay_/ },
  };

  // Cheques of the same amount that have not cleared come first, however long ago they were given.
  const [nearby, cheques] = await Promise.all([
    LedgerEntry.find(query).sort({ effectiveDate: -1 }).limit(20),
    line.debitPaise > 0 ? openCheques(line) : [],
  ]);
  const chequeNumbers = new Map(cheques.map((c) => [String(c.entry._id), c.number]));
  const entries = [...cheques.map((c) => c.entry), ...nearby.filter((e) => !chequeNumbers.has(String(e._id)))];

  // Razorpay transfers not yet found in the bank, near the same day.
  const settlements = line.creditPaise > 0
    ? await Settlement.find({ bankLineId: { $exists: false }, settledAt: { $gte: windowStart, $lte: windowEnd } }).sort({ settledAt: -1 }).limit(10)
    : [];
  const transfers = settlements.map((s) => ({
    settlementId: s._id,
    entryNo: s.settlementId,
    date: s.settledAt,
    amountPaise: s.amountPaise,
    amountRupees: s.amountPaise / 100,
    head: `Razorpay settlement${s.utr ? ` (UTR ${s.utr})` : ""}`,
    type: "settlement",
    reconciliationStatus: "unreconciled",
    confidence: (s.amountPaise === targetPaise ? "high" : "low") as "high" | "medium" | "low",
    score: s.amountPaise === targetPaise ? 90 : 10,
  }));

  const scored = entries.map((entry) => {
    let confidence: "high" | "medium" | "low" = "low";
    let score = 0;

    if (entry.amountPaise === targetPaise) {
      score += 50;
    }
    const cheque = chequeNumbers.get(String(entry._id));
    if (namesCheque(line, cheque)) {
      score += 50;
    } else if (line.reference && (entry.idempotencyKey.includes(line.reference) || entry.head.includes(line.reference))) {
      score += 50;
    }
    const daysDiff = Math.abs(entry.effectiveDate.getTime() - line.date.getTime()) / (24 * 60 * 60 * 1000);
    if (daysDiff <= 2) score += 20;

    if (score >= 70) confidence = "high";
    else if (score >= 40) confidence = "medium";

    return {
      ledgerEntryId: entry._id,
      entryNo: entry.entryNo,
      date: entry.effectiveDate,
      amountPaise: entry.amountPaise,
      amountRupees: entry.amountPaise / 100,
      head: cheque ? `${entry.head} (cheque ${cheque})` : entry.head,
      type: entry.type,
      reconciliationStatus: entry.reconciliation.status,
      confidence,
      score,
    };
  });
  return [...transfers, ...scored].sort((a, b) => b.score - a.score);
}
