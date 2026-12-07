import mongoose, { Schema, Document } from "mongoose";

export const PUBLICATION_TYPES = [
  "Newsletters",
  "Research Papers",
  "Policy Briefs",
  "Annual Reports",
  // Governance & transparency documents
  "Legal & Registration",
  "Governance Documents",
  "Organisational Policies",
  "Financial Transparency",
  "Audit Reports",
  "Public Disclosures",
  "Other",
] as const;
export type PublicationType = (typeof PUBLICATION_TYPES)[number];

export interface IPublication extends Document {
  title: string;
  type: PublicationType;
  authors: string;
  date: string;
  summary: string;
  coverUrl: string;
  downloadUrl: string;
  fileSize?: string;
  pages?: string;
  featured: boolean;
  order: number;
  /** Financial year the document covers, e.g. "2024-25". */
  fy?: string;
  /** Document version label, e.g. "1.0", "2.1". */
  docVersion: string;
  /** Private documents are kept for staff and never served on the public website. */
  visibility: "public" | "private";
  /** Only approved public documents are served publicly. */
  approvalStatus: "pending" | "approved";
  approvedBy?: string;
  approvedAt?: Date;
  /** When the document should next be reviewed (policies) or expires (certificates). */
  reviewDate?: Date;
  createdBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

const PublicationSchema = new Schema<IPublication>(
  {
    title: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: PUBLICATION_TYPES,
      default: "Research Papers",
      index: true,
    },
    authors: { type: String, default: "Islah Welfare Foundation Research Team" },
    date: { type: String, required: true },
    summary: { type: String, required: true },
    coverUrl: { type: String, default: "" },
    downloadUrl: { type: String, required: true },
    fileSize: { type: String, default: "PDF" },
    pages: { type: String, default: "Document" },
    featured: { type: Boolean, default: false, index: true },
    order: { type: Number, default: 0 },
    fy: { type: String, trim: true },
    docVersion: { type: String, default: "1.0", trim: true },
    visibility: { type: String, enum: ["public", "private"], default: "public", index: true },
    // Older records predate approvals and were already public, so they default to approved.
    approvalStatus: { type: String, enum: ["pending", "approved"], default: "approved", index: true },
    approvedBy: { type: String },
    approvedAt: { type: Date },
    reviewDate: { type: Date },
    createdBy: { type: String },
  },
  { timestamps: true }
);

export const Publication = mongoose.model<IPublication>("Publication", PublicationSchema);

