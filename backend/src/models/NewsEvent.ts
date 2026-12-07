import mongoose, { Schema, Document } from "mongoose";

export type ContentStatus =
  | "draft"
  | "submitted"
  | "changes_requested"
  | "approved"
  | "scheduled"
  | "published"
  | "archived"
  | "rejected";

export type NewsCategory =
  | "News & Updates"
  | "Events"
  | "Press Releases"
  | "Community Activities"
  | "Programs"
  | "Campaigns";

export interface INewsEvent extends Document {
  slug: string;
  title: string;
  category: NewsCategory;
  date: string;
  day: string;
  month: string;
  excerpt: string;
  fullStory?: string;
  image: string;
  pdfUrl?: string;
  featured?: boolean;
  location?: string;
  isUpcoming?: boolean;
  /** Event details (Events & Notices spec). */
  startTime?: string;
  endTime?: string;
  organiser?: string;
  registrationUrl?: string;
  eventStatus?: "Upcoming" | "Ongoing" | "Completed" | "Cancelled";
  impactMetrics?: string[];
  readTime?: string;
  published: boolean;
  /** Editorial workflow state. Legacy rows have none and follow `published`. */
  status?: ContentStatus;
  /** Go-live time for scheduled items; the public list hides them until then. */
  publishAt?: Date;
  publishedAt?: Date;
  publishedBy?: string;
  tags?: string[];
  seoTitle?: string;
  metaDescription?: string;
  relatedSector?: string;
  reviewNote?: string;
  createdBy?: string;
  updatedBy?: string;
  version?: number;
  author: string;
  createdAt: Date;
  updatedAt: Date;
}

const NewsEventSchema = new Schema<INewsEvent>(
  {
    slug: { type: String, required: true, unique: true, index: true },
    title: { type: String, required: true, trim: true },
    category: {
      type: String,
      enum: [
        "News & Updates",
        "Events",
        "Press Releases",
        "Community Activities",
        "Programs",
        "Campaigns",
      ],
      default: "News & Updates",
      index: true,
    },
    date: { type: String, required: true },
    day: { type: String, default: "" },
    month: { type: String, default: "" },
    excerpt: { type: String, required: true, trim: true },
    fullStory: { type: String, default: "" },
    image: { type: String, required: true },
    pdfUrl: { type: String },
    featured: { type: Boolean, default: false, index: true },
    location: { type: String },
    isUpcoming: { type: Boolean, default: false, index: true },
    startTime: { type: String, trim: true, maxlength: 20 },
    endTime: { type: String, trim: true, maxlength: 20 },
    organiser: { type: String, trim: true, maxlength: 120 },
    registrationUrl: { type: String, trim: true, maxlength: 500 },
    eventStatus: { type: String, enum: ["Upcoming", "Ongoing", "Completed", "Cancelled"] },
    impactMetrics: [{ type: String }],
    readTime: { type: String, default: "3 min" },
    published: { type: Boolean, default: false, index: true },
    status: {
      type: String,
      enum: ["draft", "submitted", "changes_requested", "approved", "scheduled", "published", "archived", "rejected"],
      index: true,
    },
    publishAt: { type: Date },
    publishedAt: { type: Date },
    publishedBy: { type: String },
    tags: [{ type: String, trim: true }],
    seoTitle: { type: String, trim: true, maxlength: 70 },
    metaDescription: { type: String, trim: true, maxlength: 170 },
    relatedSector: { type: String, uppercase: true, trim: true },
    reviewNote: { type: String },
    createdBy: { type: String },
    updatedBy: { type: String },
    version: { type: Number, default: 1 },
    author: { type: String, default: "Media & Communications Desk" },
  },
  { timestamps: true }
);

NewsEventSchema.index({ published: 1, createdAt: -1 });

export const NewsEvent = mongoose.model<INewsEvent>("NewsEvent", NewsEventSchema);

