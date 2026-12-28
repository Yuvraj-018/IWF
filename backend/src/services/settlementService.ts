import { razorpayInstance } from "../config/razorpay.js";
import type { IBankStatementLine } from "../models/BankStatement.js";
import { LedgerEntry } from "../models/LedgerEntry.js";
import { Settlement, type ISettlement } from "../models/Settlement.js";

/** Saves a settlement as Razorpay reports it. Repeats change nothing, and a bank match is never lost. */
export async function saveSettlement(s: any): Promise<void> {
  if (!s?.id || !(Number(s.amount) > 0)) return;
  await Settlement.updateOne(
    { settlementId: String(s.id) },
    {
      $set: {
        amountPaise: Number(s.amount),
        feesPaise: Number(s.fees || 0),
        taxPaise: Number(s.tax || 0),
        status: String(s.status || "processed"),
        settledAt: new Date(Number(s.created_at) * 1000 || Date.now()),
        ...(s.utr ? { utr: String(s.utr) } : {}),
      },
    },
    { upsert: true }
  );
}

/** Asks Razorpay for the newest settlements, for the days the webhook was not set up. */
export async function fetchSettlements(): Promise<number> {
  const list: any = await razorpayInstance.settlements.all({ count: 100 });
  const items = (list?.items || []).filter((s: any) => s.status === "processed");
  for (const s of items) await saveSettlement(s);
  return items.length;
}

/** The settlement a bank credit belongs to: same bank reference, or the bank names Razorpay and only one has that amount near that day. */
export async function findSettlementFor(line: Pick<IBankStatementLine, "creditPaise" | "reference" | "narration" | "date">) {
  if (!(line.creditPaise > 0)) return null;
  const day = 24 * 60 * 60 * 1000;
  const open = await Settlement.find({
    amountPaise: line.creditPaise,
    bankLineId: { $exists: false },
    settledAt: { $gte: new Date(line.date.getTime() - 6 * day), $lte: new Date(line.date.getTime() + 6 * day) },
  }).limit(5);
  const words = `${line.reference || ""} ${line.narration || ""}`.toUpperCase();
  const byReference = open.find((s) => s.utr && words.includes(s.utr.toUpperCase()));
  return byReference || (open.length === 1 && /RAZOR/.test(words) ? open[0] : null);
}

/** Which payments are inside the settlement. Empty when Razorpay cannot be asked; the match itself still stands. */
async function paymentsIn(settlement: ISettlement): Promise<string[]> {
  if (settlement.paymentIds.length) return settlement.paymentIds;
  try {
    const ist = new Date(settlement.settledAt.getTime() + 5.5 * 60 * 60 * 1000);
    const report: any = await razorpayInstance.settlements.reports({
      year: ist.getUTCFullYear(),
      month: ist.getUTCMonth() + 1,
      day: ist.getUTCDate(),
      count: 1000,
    });
    return (report?.items || [])
      .filter((i: any) => i.type === "payment" && i.settlement_id === settlement.settlementId)
      .map((i: any) => String(i.entity_id));
  } catch (e: any) {
    console.warn("Settlement payments could not be read:", e?.error?.description || e?.message || e);
    return [];
  }
}

/** The bank credit is this settlement: the online donations inside it have reached the bank. */
export async function matchSettlement(line: IBankStatementLine, settlement: ISettlement, by: string): Promise<void> {
  const claimed = await Settlement.updateOne(
    { _id: settlement._id, $or: [{ bankLineId: { $exists: false } }, { bankLineId: line._id }] },
    { $set: { bankLineId: line._id } }
  );
  if (claimed.matchedCount !== 1) throw new Error("This settlement is already matched with another bank line.");
  const ids = await paymentsIn(settlement);
  if (ids.length) {
    await Settlement.updateOne({ _id: settlement._id }, { $set: { paymentIds: ids } });
    await LedgerEntry.updateMany(
      { idempotencyKey: { $in: ids.map((id) => `rzp_pay_${id}`) }, "reconciliation.status": { $ne: "reconciled" } },
      {
        $set: {
          "reconciliation.status": "reconciled",
          "reconciliation.bankLineId": line._id,
          "reconciliation.at": new Date(),
          "reconciliation.by": by,
        },
      }
    );
  }
  line.matchStatus = "matched";
  line.settlementId = settlement._id as any;
  line.matchedLedgerEntryId = undefined;
  line.reviewedBy = by;
  line.reviewedAt = new Date();
  line.notes = `Razorpay settlement ${settlement.settlementId}${ids.length ? ` with ${ids.length} payment${ids.length === 1 ? "" : "s"}` : ""}`;
  await line.save();
}

export async function unmatchSettlement(line: IBankStatementLine): Promise<void> {
  if (!line.settlementId) return;
  await Settlement.updateOne({ _id: line.settlementId }, { $unset: { bankLineId: 1 } });
  await LedgerEntry.updateMany(
    { "reconciliation.bankLineId": line._id },
    {
      $set: { "reconciliation.status": "unreconciled" },
      $unset: { "reconciliation.bankLineId": "", "reconciliation.at": "", "reconciliation.by": "" },
    }
  );
  line.settlementId = undefined;
}
