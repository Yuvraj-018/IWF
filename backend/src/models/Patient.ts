import mongoose, { Schema, Document } from "mongoose";

export interface ICostBreakdown {
  label: string;
  amount: number;
}

export interface IPatientDocument {
  label: string;
  type: "admission" | "income" | "identity" | "medical" | "prescription" | "other";
  verified: boolean;
  /** Uploaded scan/PDF (optional; personal documents can stay private by leaving it empty). */
  fileUrl?: string;
  /** Show the file link on the public page (default off: only the label is shown). */
  public?: boolean;
}

export interface IPatientUpdate {
  date: string;
  title: string;
  text: string;
  type:
    | "registered"
    | "verification"
    | "funding"
    | "admission"
    | "surgery"
    | "treatment"
    | "progress"
    | "discharge"
    | "closed";
  /** Where the case stands on this step: finished, happening now, or still ahead. */
  status?: "done" | "current" | "upcoming";
}

export interface IDonationHistory {
  donor: string;
  amount: number;
  date: string;
  message?: string;
}

export type PatientOutcome = "treated" | "recovering" | "passed_away" | "withdrawn" | "other";

/** How a case was ended: asked for by one person and approved by another. */
export interface IPatientClosing {
  status: "requested" | "approved" | "returned" | "withdrawn" | "reopened";
  outcome: PatientOutcome;
  closedOn: string;
  summary: string;
  /** Where money that is left over goes, or how a shortfall was met. */
  balanceNote?: string;
  /** Keep the page on the website, with this summary. Off: the page is taken down when the case closes. */
  publicReport: boolean;
  requestedBy: string;
  requestedAt: Date;
  reviewedBy?: string;
  reviewedAt?: Date;
  comments?: string;
  reopenedBy?: string;
  reopenedAt?: Date;
  /** The accounts of the case on the day it was closed. */
  accounts?: { receivedRupees: number; paidRupees: number; balanceRupees: number };
}

export interface IPatient extends Document {
  slug: string;
  name: string;
  age: number;
  gender: string;
  disease: string;
  diagnosis?: string;
  hospital: string;
  hospitalAddress?: string;
  ward?: string;
  admissionDate: string;
  condition: "Critical" | "Serious" | "Stable" | "Recovering" | "Discharged";
  urgent: boolean;
  image?: string;
  neededAmount: number;
  raisedAmount: number;
  donorsCount: number;
  costBreakdown: ICostBreakdown[];
  verificationId: string;
  verifiedBy: string;
  verificationDate: string;
  story?: string[];
  familyBackground?: string;
  documents?: IPatientDocument[];
  updates?: IPatientUpdate[];
  donationHistory?: IDonationHistory[];
  status: "Active" | "Completed" | "Closed";
  closing?: IPatientClosing;
  /** Earlier requests that were returned, withdrawn or reopened. */
  pastClosings?: IPatientClosing[];
  /** Files taken off the case, kept with it for the record. */
  removedDocuments?: Array<IPatientDocument & { removedAt: Date; removedBy: string }>;
  /** Taken off the website and out of the lists. The record stays and can be brought back. */
  archivedAt?: Date;
  archivedBy?: string;
  archiveReason?: string;
  createdBy?: string;
  updatedBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

const ClosingSchema = new Schema<IPatientClosing>(
  {
    status: { type: String, enum: ["requested", "approved", "returned", "withdrawn", "reopened"], required: true },
    outcome: { type: String, enum: ["treated", "recovering", "passed_away", "withdrawn", "other"], required: true },
    closedOn: { type: String, required: true },
    summary: { type: String, required: true },
    balanceNote: { type: String },
    publicReport: { type: Boolean, default: false },
    requestedBy: { type: String, required: true },
    requestedAt: { type: Date, required: true },
    reviewedBy: { type: String },
    reviewedAt: { type: Date },
    comments: { type: String },
    reopenedBy: { type: String },
    reopenedAt: { type: Date },
    accounts: { type: new Schema({ receivedRupees: Number, paidRupees: Number, balanceRupees: Number }, { _id: false }) },
  },
  { _id: false }
);

const PatientSchema = new Schema<IPatient>(
  {
    slug: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    age: { type: Number, required: true },
    gender: { type: String, required: true },
    disease: { type: String, required: true },
    diagnosis: { type: String },
    hospital: { type: String, required: true },
    hospitalAddress: { type: String },
    ward: { type: String },
    admissionDate: {
      type: String,
      default: () => new Date().toISOString().split("T")[0],
    },
    condition: {
      type: String,
      enum: ["Critical", "Serious", "Stable", "Recovering", "Discharged"],
      default: "Critical",
    },
    urgent: { type: Boolean, default: true },
    image: { type: String },
    neededAmount: { type: Number, required: true },
    raisedAmount: { type: Number, default: 0 },
    donorsCount: { type: Number, default: 0 },
    costBreakdown: [
      {
        label: { type: String, required: true },
        amount: { type: Number, required: true },
      },
    ],
    verificationId: { type: String, required: true },
    verifiedBy: { type: String, default: "ISLAH Medical Welfare Board" },
    verificationDate: { type: String, required: true },
    story: [{ type: String }],
    familyBackground: { type: String },
    documents: [
      {
        label: { type: String },
        type: { type: String },
        verified: { type: Boolean, default: true },
        fileUrl: { type: String },
        public: { type: Boolean, default: false },
      },
    ],
    updates: [
      {
        date: { type: String },
        title: { type: String },
        text: { type: String },
        type: { type: String },
        status: { type: String, enum: ["done", "current", "upcoming"], default: "done" },
      },
    ],
    donationHistory: [
      {
        donor: { type: String },
        amount: { type: Number },
        date: { type: String },
        message: { type: String },
      },
    ],
    status: { type: String, enum: ["Active", "Completed", "Closed"], default: "Active" },
    closing: { type: ClosingSchema },
    pastClosings: [ClosingSchema],
    removedDocuments: [
      {
        label: { type: String },
        type: { type: String },
        verified: { type: Boolean },
        fileUrl: { type: String },
        public: { type: Boolean },
        removedAt: { type: Date },
        removedBy: { type: String },
      },
    ],
    archivedAt: { type: Date },
    archivedBy: { type: String },
    archiveReason: { type: String },
    createdBy: { type: String },
    updatedBy: { type: String },
  },
  { timestamps: true }
);

PatientSchema.index({ status: 1, createdAt: -1 });

export const Patient = mongoose.model<IPatient>("Patient", PatientSchema);
