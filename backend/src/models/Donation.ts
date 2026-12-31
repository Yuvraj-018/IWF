import mongoose, { Schema, Document } from "mongoose";

export interface IDonation extends Document {
  receiptNo: string;
  certificateNo?: string;
  donationNo?: string;
  donorName: string;
  donorType: "Individual" | "Corporate";
  email: string;
  phone: string;
  countryCode: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  financialType: string;
  frequency: "One Time" | "Monthly" | "Quarterly" | "Yearly";
  amount: number;
  amountPaise?: number;
  grossPaise?: number;
  /** Razorpay's fee, GST included. */
  feePaise?: number;
  /** The GST part of feePaise, for information only: never subtract it again. */
  taxOnFeePaise?: number;
  netPaise?: number;
  workAreaId?: string;
  initiativeId?: string;
  source?: "online" | "upi" | "bank_transfer" | "cash" | "cheque" | "other";
  /** Income head code from config/financeTaxonomy (individual_donation, grant, ...). */
  incomeHead?: string;
  /** Receiving office code (DBG, DEL, PAT, MRT). */
  office?: string;
  /** Date the money was actually received (cash handed over / cheque cleared). */
  receivedDate?: Date;
  /**
   * Maker-checker state for manually entered receipts (cash, cheque, bank transfer).
   * Gateway receipts never set it: they are verified by Razorpay.
   */
  approvalStatus?: "submitted" | "approved" | "rejected";
  approval?: { by?: string; at?: Date; comments?: string };
  submittedBy?: string;
  /** Proof of a hand-entered receipt: cheque photo, deposit slip, bank advice. */
  evidenceUrls?: string[];
  taxExemption: boolean;
  pan?: string;
  panFileUrl?: string;
  /** The 80G certificate (Form 10BE) given to the donor. Absent while it is pending. */
  certificate80G?: { number?: string; issuedOn: Date; by?: string; at?: Date };
  donorPhotoUrl?: string;
  /** Mobile and email printed on the receipt, kept when the donor changes theirs in My Account. */
  receiptContact?: { email?: string; phone?: string };
  patientSlug?: string;
  paymentMode: "Online" | "Bank Transfer" | "Cheque" | "Cash";
  paymentStatus: "Pending" | "Success" | "Failed" | "Refunded" | "Partially Refunded";
  transactionId?: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  razorpaySignature?: string;
  /** Set once the linked patient's raisedAmount has been credited, so retries never credit twice. */
  patientCreditedAt?: Date;
  /** Set once the receipt email has been sent, so retries never send it twice. */
  receiptEmailSentAt?: Date;
  /** Staff were told about this online donation by email. */
  staffAlertedAt?: Date;
  /** Set while a refund is being sent, so two clicks cannot send it twice. */
  refundLockedAt?: Date;
  websiteConsent?: string;
  isPublicConsent?: boolean;
  recurringPledge?: boolean;
  pledgeMonths?: string;
  reminder?: "None" | "Monthly" | "Yearly";
  notes?: string;
  metadata?: Record<string, any>;
  englishTranslation?: { text: string; by?: string; at?: Date };
  createdAt: Date;
  updatedAt: Date;
}

const DonationSchema = new Schema<IDonation>(
  {
    receiptNo: { type: String, required: true, unique: true, index: true },
    certificateNo: { type: String, index: true },
    donationNo: { type: String, index: true },
    donorName: { type: String, required: true },
    donorType: { type: String, enum: ["Individual", "Corporate"], default: "Individual" },
    email: { type: String, required: true },
    phone: { type: String, required: true },
    countryCode: { type: String, default: "+91" },
    address: { type: String, default: "" },
    city: { type: String, default: "Not Specified" },
    state: { type: String, default: "Not Specified" },
    pincode: { type: String, default: "" }, // only collected when a tax receipt is requested
    financialType: { type: String, required: true },
    frequency: { type: String, enum: ["One Time", "Monthly", "Quarterly", "Yearly"], default: "One Time" },
    amount: { type: Number, required: true, min: 10 },
    amountPaise: { type: Number },
    grossPaise: { type: Number },
    feePaise: { type: Number, default: 0 },
    taxOnFeePaise: { type: Number, default: 0 },
    netPaise: { type: Number },
    workAreaId: { type: String, index: true },
    initiativeId: { type: String, index: true },
    source: { type: String },
    incomeHead: { type: String, index: true },
    office: { type: String },
    receivedDate: { type: Date },
    approvalStatus: { type: String, enum: ["submitted", "approved", "rejected"] },
    approval: {
      by: { type: String },
      at: { type: Date },
      comments: { type: String },
    },
    submittedBy: { type: String },
    evidenceUrls: { type: [String], default: undefined },
    taxExemption: { type: Boolean, default: false },
    pan: { type: String },
    panFileUrl: { type: String },
    certificate80G: {
      type: new Schema(
        { number: { type: String }, issuedOn: { type: Date, required: true }, by: { type: String }, at: { type: Date } },
        { _id: false }
      ),
      default: undefined,
    },
    donorPhotoUrl: { type: String },
    receiptContact: { type: new Schema({ email: { type: String }, phone: { type: String } }, { _id: false }) },
    patientSlug: { type: String },
    paymentMode: { type: String, enum: ["Online", "Bank Transfer", "Cheque", "Cash"], default: "Online" },
    paymentStatus: {
      type: String,
      enum: ["Pending", "Success", "Failed", "Refunded", "Partially Refunded"],
      default: "Pending",
    },
    transactionId: { type: String },
    razorpayOrderId: { type: String },
    razorpayPaymentId: { type: String },
    razorpaySignature: { type: String },
    patientCreditedAt: { type: Date },
    receiptEmailSentAt: { type: Date },
    staffAlertedAt: { type: Date },
    refundLockedAt: { type: Date },
    websiteConsent: { type: String },
    isPublicConsent: { type: Boolean, default: false },
    recurringPledge: { type: Boolean },
    pledgeMonths: { type: String },
    reminder: { type: String, enum: ["None", "Monthly", "Yearly"], default: "None" },
    notes: { type: String },
    metadata: { type: Schema.Types.Mixed, default: {} },
    /** Staff's checked English of answers given in another language. */
    englishTranslation: { type: { text: String, by: String, at: Date }, _id: false, default: undefined },
  },
  { timestamps: true }
);

// Auto-populate paise amounts if missing
DonationSchema.pre("save", function () {
  if (this.amount && !this.amountPaise) {
    this.amountPaise = Math.round(this.amount * 100);
  }
  if (!this.grossPaise && this.amountPaise) {
    this.grossPaise = this.amountPaise;
  }
  if (!this.netPaise && this.grossPaise) {
    this.netPaise = this.grossPaise - (this.feePaise || 0);
  }
  if (!this.donationNo && this.receiptNo) {
    this.donationNo = this.receiptNo;
  }
});

// High-speed indexes for payments, tax exemptions, and webhook lookups
DonationSchema.index({ paymentStatus: 1, createdAt: -1 });
DonationSchema.index({ razorpayOrderId: 1 });
// One donation per Razorpay payment: the verify call, its retries and the webhook can all arrive at
// once on a slow connection, and this index makes the second insert fail instead of double-counting.
DonationSchema.index(
  { razorpayPaymentId: 1 },
  {
    name: "razorpayPaymentId_unique",
    unique: true,
    partialFilterExpression: { razorpayPaymentId: { $type: "string" } },
  }
);
DonationSchema.index({ email: 1 });
DonationSchema.index({ patientSlug: 1 }, { partialFilterExpression: { patientSlug: { $type: "string" } } });
DonationSchema.index({ phone: 1 });
DonationSchema.index({ workAreaId: 1, createdAt: -1 });
// Unfiltered "latest donations" list in the CMS sorts on createdAt alone.
DonationSchema.index({ createdAt: -1 });
// Small partial index: only manual entries carry approvalStatus. The filter is $exists rather than
// $type because the query planner can prove {approvalStatus: "submitted"} implies $exists but not $type,
// so the older $type index ("approvalStatus_1_createdAt_-1") is never chosen and can be dropped.
DonationSchema.index(
  { approvalStatus: 1, createdAt: -1 },
  { name: "approvalStatus_createdAt_manual", partialFilterExpression: { approvalStatus: { $exists: true } } }
);

export const Donation = mongoose.model<IDonation>("Donation", DonationSchema);
