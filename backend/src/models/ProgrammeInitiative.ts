import mongoose, { Document, Schema } from "mongoose";

/** Programme statuses from the spec. "Upcoming" is kept so older records stay valid. */
export const INITIATIVE_STATUSES = [
  "Proposed",
  "Planned",
  "Active",
  "Temporarily Paused",
  "Completed",
  "Archived",
  "Upcoming",
] as const;
export type InitiativeStatus = (typeof INITIATIVE_STATUSES)[number];

export interface IProgrammeInitiative extends Document {
  title: string;
  /** Short initiative code, e.g. EDU-SCH-01. */
  code?: string;
  sector: string;
  sectorCode: string;
  office?: string;
  location?: string;
  targetBeneficiaries: number;
  /** Planning figure only. Actual spend always comes from the expense register. */
  allocatedBudget: number;
  leadOfficer: string;
  status: InitiativeStatus;
  progressPct: number;
  startDate?: Date;
  endDate?: Date;
  // Public-facing content (managed through the CMS, never touches finance records)
  shortDescription?: string;
  publicDescription?: string;
  /** Who the initiative is for, e.g. "School-going girls of rural Darbhanga". */
  targetCommunity?: string;
  /** The problem it answers. */
  challenges?: string;
  approach?: string;
  expectedOutcomes: string[];
  /** Projects that belong to it, one line each. */
  projects: string[];
  /** Plans, agreements, photos: for staff, never on the website. */
  documentUrls: string[];
  objectives: string[];
  keyActivities: string[];
  imageUrl?: string;
  publicationStatus: "draft" | "published";
  lastUpdateAt?: Date;
  createdBy: mongoose.Types.ObjectId;
  updatedBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

const ProgrammeInitiativeSchema = new Schema<IProgrammeInitiative>(
  {
    title: { type: String, required: true, trim: true },
    code: { type: String, trim: true, uppercase: true },
    sector: { type: String, required: true, trim: true },
    sectorCode: { type: String, required: true, uppercase: true, trim: true, index: true },
    office: { type: String },
    location: { type: String, trim: true },
    targetBeneficiaries: { type: Number, required: true, min: 0 },
    allocatedBudget: { type: Number, required: true, min: 0 },
    leadOfficer: { type: String, required: true, trim: true },
    status: { type: String, enum: INITIATIVE_STATUSES, default: "Active", index: true },
    progressPct: { type: Number, min: 0, max: 100, default: 0 },
    startDate: { type: Date },
    endDate: { type: Date },
    shortDescription: { type: String, trim: true, maxlength: 400 },
    publicDescription: { type: String, trim: true },
    targetCommunity: { type: String, trim: true },
    challenges: { type: String, trim: true },
    approach: { type: String, trim: true },
    expectedOutcomes: [{ type: String, trim: true }],
    projects: [{ type: String, trim: true }],
    documentUrls: [{ type: String }],
    objectives: [{ type: String, trim: true }],
    keyActivities: [{ type: String, trim: true }],
    imageUrl: { type: String },
    publicationStatus: { type: String, enum: ["draft", "published"], default: "draft", index: true },
    lastUpdateAt: { type: Date },
    createdBy: { type: Schema.Types.ObjectId, ref: "Admin", required: true },
    updatedBy: { type: String },
  },
  { timestamps: true }
);

ProgrammeInitiativeSchema.index(
  { code: 1 },
  { unique: true, partialFilterExpression: { code: { $type: "string" } } }
);

export const ProgrammeInitiative = mongoose.model<IProgrammeInitiative>(
  "ProgrammeInitiative",
  ProgrammeInitiativeSchema
);
