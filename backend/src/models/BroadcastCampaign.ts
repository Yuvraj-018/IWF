import mongoose, { Document, Schema } from "mongoose";

export const AUDIENCES = ["enquiries", "donors", "members", "volunteers", "mentors", "partners"] as const;
export type Audience = (typeof AUDIENCES)[number];

export interface IBroadcastCampaign extends Document {
  title: string;
  /** Groups the email goes to. Missing on records from before emails were sent from here. */
  audiences?: Audience[];
  targetAudience: string;
  recipientCount: number;
  sentCount: number;
  failedCount: number;
  channel: "Email Newsletter" | "SMS Alert" | "WhatsApp Notice";
  message: string;
  link?: { label: string; url: string };
  status: "Draft" | "Queued" | "Sending" | "Delivered" | "Failed";
  /** Why sending stopped before the end. */
  pausedReason?: string;
  finishedAt?: Date;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const BroadcastCampaignSchema = new Schema<IBroadcastCampaign>(
  {
    title: { type: String, required: true, trim: true },
    audiences: { type: [String], enum: AUDIENCES, default: undefined },
    targetAudience: { type: String, required: true, trim: true },
    recipientCount: { type: Number, required: true, min: 0 },
    sentCount: { type: Number, default: 0 },
    failedCount: { type: Number, default: 0 },
    channel: { type: String, enum: ["Email Newsletter", "SMS Alert", "WhatsApp Notice"], required: true },
    message: { type: String, required: true, trim: true },
    link: { type: new Schema({ label: String, url: String }, { _id: false }) },
    status: { type: String, enum: ["Draft", "Queued", "Sending", "Delivered", "Failed"], default: "Queued", index: true },
    pausedReason: { type: String },
    finishedAt: { type: Date },
    createdBy: { type: Schema.Types.ObjectId, ref: "Admin", required: true },
  },
  { timestamps: true }
);

export const BroadcastCampaign = mongoose.model<IBroadcastCampaign>(
  "BroadcastCampaign",
  BroadcastCampaignSchema
);

export interface IBroadcastRecipient {
  campaign: mongoose.Types.ObjectId;
  email: string;
  name?: string;
  /** "unsure": sending was cut off, so the email may have arrived; it is never sent twice. "skipped": unsubscribed. */
  status: "pending" | "sending" | "sent" | "failed" | "unsure" | "skipped";
  error?: string;
  at?: Date;
}

const BroadcastRecipientSchema = new Schema<IBroadcastRecipient>({
  campaign: { type: Schema.Types.ObjectId, ref: "BroadcastCampaign", required: true },
  email: { type: String, required: true },
  name: { type: String },
  status: { type: String, enum: ["pending", "sending", "sent", "failed", "unsure", "skipped"], default: "pending" },
  error: { type: String },
  at: { type: Date },
});
// One email per person per broadcast.
BroadcastRecipientSchema.index({ campaign: 1, email: 1 }, { unique: true });
BroadcastRecipientSchema.index({ campaign: 1, status: 1 });

export const BroadcastRecipient = mongoose.model<IBroadcastRecipient>("BroadcastRecipient", BroadcastRecipientSchema);

/** People who asked not to get broadcasts. Receipts, cards and codes still reach them. */
export const EmailOptOut = mongoose.model(
  "EmailOptOut",
  new Schema({ email: { type: String, required: true, unique: true }, at: { type: Date, default: Date.now } })
);
