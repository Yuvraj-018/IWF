import mongoose, { Schema, Document } from "mongoose";

export type PaymentAttemptStatus = "started" | "authorized" | "failed" | "paid";

/**
 * One row per Razorpay order the website created, so staff also see payments that were left or failed.
 * It is not income: reports and totals never read it. Rows go away by themselves after six months.
 */
export interface IPaymentAttempt extends Document {
  orderId: string;
  kind: "donation" | "membership";
  status: PaymentAttemptStatus;
  amountPaise: number;
  name?: string;
  email?: string;
  phone?: string;
  purpose?: string;
  paymentId?: string;
  failureReason?: string;
  failures: number;
  /** The filled donation form, until the money arrives (at most a week). */
  form?: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
}

const PaymentAttemptSchema = new Schema<IPaymentAttempt>(
  {
    orderId: { type: String, required: true, unique: true },
    kind: { type: String, enum: ["donation", "membership"], required: true },
    status: { type: String, enum: ["started", "authorized", "failed", "paid"], default: "started" },
    amountPaise: { type: Number, required: true },
    name: { type: String },
    email: { type: String },
    phone: { type: String },
    purpose: { type: String },
    paymentId: { type: String },
    failureReason: { type: String },
    failures: { type: Number, default: 0 },
    form: { type: Schema.Types.Mixed },
  },
  { timestamps: true }
);
PaymentAttemptSchema.index({ status: 1, createdAt: -1 });
PaymentAttemptSchema.index({ createdAt: 1 }, { expireAfterSeconds: 180 * 24 * 60 * 60 });

export const PaymentAttempt = mongoose.model<IPaymentAttempt>("PaymentAttempt", PaymentAttemptSchema);
