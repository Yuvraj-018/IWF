import mongoose, { Document, Schema, Types } from "mongoose";

/**
 * Revision history for published CMS content. A snapshot of the previous state is stored
 * whenever live content is changed or a workflow action is taken, so any earlier version
 * can be inspected. Only the most recent MAX_VERSIONS per item are kept.
 */
export interface IContentVersion extends Document {
  contentType: "news" | "publication";
  contentId: Types.ObjectId;
  version: number;
  action: string;
  status?: string;
  snapshot: Record<string, unknown>;
  by: string;
  createdAt: Date;
}

const ContentVersionSchema = new Schema<IContentVersion>(
  {
    contentType: { type: String, required: true },
    contentId: { type: Schema.Types.ObjectId, required: true },
    version: { type: Number, required: true },
    action: { type: String, required: true },
    status: { type: String },
    snapshot: { type: Schema.Types.Mixed, required: true },
    by: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

ContentVersionSchema.index({ contentType: 1, contentId: 1, createdAt: -1 });

export const ContentVersion = mongoose.model<IContentVersion>("ContentVersion", ContentVersionSchema);

const MAX_VERSIONS = 20;

/** Stores a snapshot and trims history beyond MAX_VERSIONS. Never throws. */
export async function recordContentVersion(entry: {
  contentType: IContentVersion["contentType"];
  contentId: Types.ObjectId | string;
  version: number;
  action: string;
  status?: string;
  snapshot: Record<string, unknown>;
  by: string;
}): Promise<void> {
  try {
    const { _id, __v, ...snapshot } = entry.snapshot as any;
    await ContentVersion.create({ ...entry, snapshot });
    if (entry.version <= MAX_VERSIONS) return;
    const stale = await ContentVersion.find({ contentType: entry.contentType, contentId: entry.contentId })
      .sort({ createdAt: -1 })
      .skip(MAX_VERSIONS)
      .select("_id")
      .lean();
    if (stale.length) await ContentVersion.deleteMany({ _id: { $in: stale.map((v) => v._id) } });
  } catch (err) {
    console.warn("recordContentVersion warning:", err);
  }
}
