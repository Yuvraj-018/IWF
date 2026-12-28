import mongoose, { Document, Schema, Types } from "mongoose";

export type ProgrammeUpdateStatus = "draft" | "submitted" | "approved" | "rejected";

/**
 * Periodic progress / impact update for an initiative (Programme Management form, part 2).
 *
 * Activities, outputs and outcomes are separate fields on purpose: the spec requires that
 * work done, what it produced and the change it caused are never mixed up.
 *
 * Version history: an approved update is never edited. Changing it creates a new document
 * with version + 1 and `supersedes` pointing at the previous one.
 */
export interface IProgrammeUpdate extends Document {
  initiativeId: Types.ObjectId;
  sectorCode: string;
  periodFrom: Date;
  periodTo: Date;
  /** What was planned for the period, next to what was done. */
  activitiesPlanned?: string;
  activities: string;
  outputs: string;
  outcomes: string;
  beneficiariesReached: number;
  /** How the people reached were counted, e.g. attendance register, once per person. */
  countingMethod?: string;
  /** Targets of the period and the result against each. */
  targetsResults?: string;
  lessonsLearned?: string;
  progressPct?: number;
  location?: string;
  challenges?: string;
  nextSteps?: string;
  evidenceUrls: string[];
  /** Safe to show on the public website once approved (no beneficiary personal data). */
  isPublic: boolean;
  status: ProgrammeUpdateStatus;
  version: number;
  supersedes?: Types.ObjectId;
  supersededAt?: Date;
  createdBy: string;
  submittedBy?: string;
  submittedAt?: Date;
  reviewedBy?: string;
  reviewedAt?: Date;
  reviewComments?: string;
  createdAt: Date;
  updatedAt: Date;
}

const ProgrammeUpdateSchema = new Schema<IProgrammeUpdate>(
  {
    initiativeId: { type: Schema.Types.ObjectId, ref: "ProgrammeInitiative", required: true },
    sectorCode: { type: String, required: true, uppercase: true },
    periodFrom: { type: Date, required: true },
    periodTo: { type: Date, required: true },
    activitiesPlanned: { type: String, trim: true },
    activities: { type: String, required: true, trim: true },
    outputs: { type: String, default: "", trim: true },
    outcomes: { type: String, default: "", trim: true },
    beneficiariesReached: { type: Number, default: 0, min: 0 },
    countingMethod: { type: String, trim: true },
    targetsResults: { type: String, trim: true },
    lessonsLearned: { type: String, trim: true },
    progressPct: { type: Number, min: 0, max: 100 },
    location: { type: String, trim: true },
    challenges: { type: String, trim: true },
    nextSteps: { type: String, trim: true },
    evidenceUrls: [{ type: String }],
    isPublic: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ["draft", "submitted", "approved", "rejected"],
      default: "draft",
    },
    version: { type: Number, default: 1 },
    supersedes: { type: Schema.Types.ObjectId, ref: "ProgrammeUpdate" },
    supersededAt: { type: Date },
    createdBy: { type: String, required: true },
    submittedBy: { type: String },
    submittedAt: { type: Date },
    reviewedBy: { type: String },
    reviewedAt: { type: Date },
    reviewComments: { type: String },
  },
  { timestamps: true }
);

ProgrammeUpdateSchema.index({ initiativeId: 1, periodTo: -1 });
ProgrammeUpdateSchema.index({ status: 1, createdAt: -1 });

export const ProgrammeUpdate = mongoose.model<IProgrammeUpdate>("ProgrammeUpdate", ProgrammeUpdateSchema);
