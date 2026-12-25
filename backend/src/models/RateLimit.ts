import mongoose, { Schema } from "mongoose";

/** Request counters shared by all server instances; Vercel instances do not share memory. */
export interface IRateLimit {
  /** Hashed name of what is limited, plus the time window. */
  _id: string;
  count: number;
  expiresAt: Date;
}

const RateLimitSchema = new Schema<IRateLimit>(
  {
    _id: { type: String, required: true },
    count: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false }
);

RateLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RateLimit = mongoose.model<IRateLimit>("RateLimit", RateLimitSchema);
