import mongoose, { Schema, Document } from "mongoose";

/**
 * A membership form whose payment was started. If the browser closes right after paying, the membership is
 * still created from this copy. Removed once it is used, and by itself after a week.
 */
export interface IPendingMembership extends Document {
  orderId: string;
  /** Last 10 digits / lower case, to find the form again when the person comes back. */
  phone: string;
  email: string;
  memberNo?: string;
  memberData: Record<string, any>;
  createdAt: Date;
}

const PendingMembershipSchema = new Schema<IPendingMembership>({
  orderId: { type: String, required: true, unique: true },
  phone: { type: String, default: "", index: true },
  email: { type: String, default: "", index: true },
  memberNo: { type: String },
  memberData: { type: Schema.Types.Mixed, default: {} },
  createdAt: { type: Date, default: Date.now, expires: 7 * 24 * 60 * 60 },
});

export const PendingMembership = mongoose.model<IPendingMembership>("PendingMembership", PendingMembershipSchema);
