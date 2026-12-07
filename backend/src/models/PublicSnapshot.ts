import mongoose, { Schema, Document } from "mongoose";

export interface ISectorSpendSummary {
  workAreaId: string;
  name: string;
  amountRupees: number;
  percentage: number;
}

export interface IPublicSnapshot extends Document {
  snapshotNo: string;
  title: string;
  fy: string;
  periodFrom: Date;
  periodTo: Date;
  totalDonationsRupees: number;
  totalExpenditureRupees: number;
  netSurplusRupees: number;
  /** Refunds paid back to donors in the period. */
  refundsRupees?: number;
  /** Approved expenses not yet paid ("committed", never counted as spent). */
  committedRupees?: number;
  /** Share of received amount already matched to bank statements. */
  reconciledPercentage?: number;
  sectorSpend: ISectorSpendSummary[];
  metrics: {
    totalDonorsCount: number;
    receiptsIssuedCount: number;
    impactBeneficiariesCount?: number;
    onlineSharePercentage?: number;
    offlineSharePercentage?: number;
  };
  auditNotes?: string;
  publishedBy: string;
  /** Who generated the draft; publishing it is a separate, re-authenticated step. */
  generatedBy?: string;
  isPublished: boolean;
  publishedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const SectorSpendSummarySchema = new Schema<ISectorSpendSummary>(
  {
    workAreaId: { type: String, required: true },
    name: { type: String, required: true },
    amountRupees: { type: Number, required: true },
    percentage: { type: Number, required: true },
  },
  { _id: false }
);

const PublicSnapshotSchema = new Schema<IPublicSnapshot>(
  {
    snapshotNo: { type: String, required: true, unique: true, index: true },
    title: { type: String, required: true },
    fy: { type: String, required: true, index: true },
    periodFrom: { type: Date, required: true },
    periodTo: { type: Date, required: true },
    totalDonationsRupees: { type: Number, required: true },
    totalExpenditureRupees: { type: Number, required: true },
    netSurplusRupees: { type: Number, required: true },
    refundsRupees: { type: Number, default: 0 },
    committedRupees: { type: Number, default: 0 },
    reconciledPercentage: { type: Number, default: 0 },
    sectorSpend: [SectorSpendSummarySchema],
    metrics: {
      totalDonorsCount: { type: Number, default: 0 },
      receiptsIssuedCount: { type: Number, default: 0 },
      impactBeneficiariesCount: { type: Number, default: 0 },
      onlineSharePercentage: { type: Number, default: 0 },
      offlineSharePercentage: { type: Number, default: 0 },
    },
    auditNotes: { type: String },
    publishedBy: { type: String, required: true },
    generatedBy: { type: String },
    isPublished: { type: Boolean, default: false, index: true },
    publishedAt: { type: Date },
  },
  { timestamps: true }
);

PublicSnapshotSchema.index({ isPublished: 1, fy: -1 });

export const PublicSnapshot = mongoose.model<IPublicSnapshot>("PublicSnapshot", PublicSnapshotSchema);

