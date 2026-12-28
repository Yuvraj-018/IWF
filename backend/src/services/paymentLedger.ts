import { createHash } from "node:crypto";
import { Types } from "mongoose";
import { LedgerEntry } from "../models/LedgerEntry.js";
import { financialYearOf, getNextTransactionNo, monthKeyOf } from "../utils/idGenerator.js";

interface LedgerPost {
  idempotencyKey: string;
  /** When the money moved. */
  on?: Date;
  [field: string]: any;
}

/** The same key always gives the same record id, so the database itself refuses a second copy. */
const idFor = (key: string) => new Types.ObjectId(createHash("sha256").update(key).digest("hex").slice(0, 24));

/** Posts one ledger entry, once per key, however often it is asked for. Returns true when it was new. */
export async function postLedgerOnce({ idempotencyKey, on = new Date(), ...entry }: LedgerPost): Promise<boolean> {
  if (await LedgerEntry.exists({ idempotencyKey })) return false;
  try {
    // Created, not upserted: the ledger refuses updates to its money fields, upserts included.
    await LedgerEntry.create({
      _id: idFor(idempotencyKey),
      entryNo: await getNextTransactionNo(),
      effectiveDate: on,
      postedAt: new Date(),
      fy: financialYearOf(on),
      month: monthKeyOf(on),
      idempotencyKey,
      ...entry,
    });
    return true;
  } catch (e: any) {
    // A concurrent call posted the same entry first.
    if (e?.code !== 11000) throw e;
    return false;
  }
}

/** Money received through Razorpay, once per payment. */
export const postPaymentLedgerOnce = (paymentId: string, entry: Record<string, any>) =>
  postLedgerOnce({ idempotencyKey: `rzp_pay_${paymentId}`, direction: "credit", paymentMethod: "Razorpay / Online", ...entry });
