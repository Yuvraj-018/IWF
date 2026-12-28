import mongoose, { Schema, Document, Types } from "mongoose";

/** A donor's bank asked for a payment back (chargeback). Staff answer it in Razorpay's dashboard. */
export interface IPaymentDispute extends Document {
  disputeId: string;
  paymentId: string;
  donationId?: Types.ObjectId;
  amountPaise: number;
  reason?: string;
  phase?: string;
  status: string;
  respondBy?: Date;
  /** Razorpay's time of the newest event, because events can arrive in any order. */
  lastEventAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const PaymentDisputeSchema = new Schema<IPaymentDispute>(
  {
    disputeId: { type: String, required: true, unique: true },
    paymentId: { type: String, required: true, index: true },
    donationId: { type: Schema.Types.ObjectId, ref: "Donation" },
    amountPaise: { type: Number, required: true },
    reason: { type: String },
    phase: { type: String },
    status: { type: String, required: true, index: true },
    respondBy: { type: Date },
    lastEventAt: { type: Date, required: true },
  },
  { timestamps: true }
);

export const PaymentDispute = mongoose.model<IPaymentDispute>("PaymentDispute", PaymentDisputeSchema);
