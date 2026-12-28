import mongoose, { Schema, Document, Types } from "mongoose";

/** Money Razorpay sent to ISLAH's bank account: one transfer for many payments, less Razorpay's fees. */
export interface ISettlement extends Document {
  settlementId: string;
  /** What reached the bank. */
  amountPaise: number;
  /** Razorpay's fees on this settlement, GST included. */
  feesPaise: number;
  taxPaise: number;
  utr?: string;
  status: string;
  settledAt: Date;
  bankLineId?: Types.ObjectId;
  /** Payments inside the settlement, when Razorpay could be asked. */
  paymentIds: string[];
  createdAt: Date;
  updatedAt: Date;
}

const SettlementSchema = new Schema<ISettlement>(
  {
    settlementId: { type: String, required: true, unique: true },
    amountPaise: { type: Number, required: true },
    feesPaise: { type: Number, default: 0 },
    taxPaise: { type: Number, default: 0 },
    utr: { type: String, index: true },
    status: { type: String, default: "processed" },
    settledAt: { type: Date, required: true, index: true },
    bankLineId: { type: Schema.Types.ObjectId, ref: "BankStatementLine" },
    paymentIds: { type: [String], default: [] },
  },
  { timestamps: true }
);

export const Settlement = mongoose.model<ISettlement>("Settlement", SettlementSchema);
