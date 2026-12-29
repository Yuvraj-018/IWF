import mongoose, { Schema, Document } from "mongoose";

/**
 * One-time codes live in the database, not in memory: on Vercel the send and the verify request
 * usually land on different serverless instances, which do not share memory.
 */
export interface IOtp extends Document {
  /** `${purpose}:${subject}`, e.g. "member_lookup:<memberId>" — one active code per key. */
  key: string;
  purpose: "member_lookup" | "verify_phone" | "donor_lookup" | "change_contact";
  /** HMAC of the code; the plain code is never stored. */
  codeHash: string;
  memberId?: mongoose.Types.ObjectId;
  attempts: number;
  expiresAt: Date;
  lastSentAt: Date;
  /** Sends inside the current hour window, to cap SMS spend per person. */
  sendCount: number;
  windowStartedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const OtpSchema = new Schema<IOtp>(
  {
    key: { type: String, required: true, unique: true },
    purpose: { type: String, enum: ["member_lookup", "verify_phone", "donor_lookup", "change_contact"], required: true },
    codeHash: { type: String, required: true },
    memberId: { type: Schema.Types.ObjectId, ref: "Member" },
    attempts: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
    lastSentAt: { type: Date, required: true },
    sendCount: { type: Number, default: 1 },
    windowStartedAt: { type: Date, required: true },
  },
  { timestamps: true }
);

// Mongo removes a record an hour after its code expires (the hour keeps the per-hour send cap working).
OtpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 3600 });

export const Otp = mongoose.model<IOtp>("Otp", OtpSchema);
