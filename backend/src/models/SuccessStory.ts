import mongoose, { Schema, Document } from "mongoose";

export interface ISuccessStory extends Document {
  title: string;
  category: string;
  personName: string;
  village: string;
  state: string;
  excerpt: string;
  fullStory: string;
  /** Testimonial in the beneficiary's (or family's) own words, shown on the story card. */
  quote: string;
  /** Who said it, e.g. "Rukhsana, mother of the patient". Defaults to personName. */
  quoteBy: string;
  image: string;
  videoUrl?: string;
  impactMetrics: string[];
  featured: boolean;
  order: number;
  createdAt: Date;
  updatedAt: Date;
}

const SuccessStorySchema = new Schema<ISuccessStory>(
  {
    title: { type: String, required: true, trim: true },
    category: {
      type: String,
      required: true,
      index: true,
    },
    personName: { type: String, required: true, trim: true },
    village: { type: String, default: "" },
    state: { type: String, default: "Bihar" },
    excerpt: { type: String, required: true },
    fullStory: { type: String, required: true },
    quote: { type: String, default: "", trim: true, maxlength: 600 },
    quoteBy: { type: String, default: "", trim: true, maxlength: 120 },
    image: { type: String, default: "" },
    videoUrl: { type: String, default: "" },
    impactMetrics: [{ type: String }],
    featured: { type: Boolean, default: false, index: true },
    order: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export const SuccessStory = mongoose.model<ISuccessStory>("SuccessStory", SuccessStorySchema);

