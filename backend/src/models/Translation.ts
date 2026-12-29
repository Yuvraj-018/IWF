import mongoose, { Schema } from "mongoose";

/**
 * A translation staff wrote or checked in the CMS (Site-wide › Languages). English is the master text and
 * the key; a piece of text appears on the website in a language only once it is "reviewed".
 */
export interface ITranslation {
  lang: string;
  source: string;
  text: string;
  status: "draft" | "reviewed";
  updatedBy?: string;
  updatedAt: Date;
}

const TranslationSchema = new Schema<ITranslation>(
  {
    lang: { type: String, required: true },
    source: { type: String, required: true, maxlength: 4000 },
    text: { type: String, required: true, maxlength: 8000 },
    status: { type: String, enum: ["draft", "reviewed"], default: "draft" },
    updatedBy: { type: String },
  },
  { timestamps: { createdAt: false, updatedAt: true } }
);
TranslationSchema.index({ lang: 1, source: 1 }, { unique: true });

export const Translation = mongoose.model<ITranslation>("Translation", TranslationSchema);
