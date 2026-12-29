import mongoose, { Schema, Document } from "mongoose";

export type MemberCategory = "Community" | "Contributing" | "Patron" | "Blue" | "Yellow" | "Green" | "Orange";

export interface IMember extends Document {
  memberNo: string;
  name: string;
  fatherName?: string;
  category: MemberCategory;
  annualFee: number;
  membershipPeriod?: number;
  email: string;
  phone: string;
  countryCode?: string;
  state: string;
  district: string;
  address?: string;
  pincode?: string;
  paymentMode?: string;
  transactionId?: string;
  paymentDate?: string;
  consentDisplay?: string;
  isPublicConsent?: boolean;
  photoUrl?: string;
  status: "Active" | "Expired" | "Pending";
  validFrom: Date;
  validTill: Date;
  receiptNo?: string;
  /** What the latest membership payment covered, for its receipt. Missing on members enrolled before this was kept. */
  lastPayment?: { type: "New Membership" | "Renewal"; paidAt: Date; from: Date; years: number; amount: number };
  certificateNo?: string;
  /**
   * What is printed on the current card, certificate and fee receipt. Set when they are issued, so a later
   * change in My Account does not alter them; the next renewal issues new ones. Missing on older members.
   */
  issued?: { name?: string; photoUrl?: string };
  metadata?: Record<string, any>;
  englishTranslation?: { text: string; by?: string; at?: Date };
  /** Member's own login password (scrypt "salt:hash"); never returned by queries unless asked for. */
  passwordHash?: string;
  passwordSetAt?: Date;
  /** Wrong passwords in a row; the account pauses password login for a while after too many. */
  failedLogins?: number;
  loginLockedUntil?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const MemberSchema = new Schema<IMember>(
  {
    memberNo: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    fatherName: { type: String },
    category: {
      type: String,
      enum: ["Community", "Contributing", "Patron", "Blue", "Yellow", "Green", "Orange"],
      required: true,
    },
    annualFee: { type: Number, required: true },
    membershipPeriod: { type: Number, default: 1 },
    email: { type: String, required: true },
    phone: { type: String, required: true },
    countryCode: { type: String, default: "+91" },
    state: { type: String, required: true },
    district: { type: String, required: true },
    address: { type: String },
    pincode: { type: String },
    paymentMode: { type: String, default: "UPI" },
    transactionId: { type: String },
    paymentDate: { type: String },
    consentDisplay: { type: String },
    isPublicConsent: { type: Boolean, default: false },
    photoUrl: { type: String },
    status: { type: String, enum: ["Active", "Expired", "Pending"], default: "Active" },
    validFrom: { type: Date, default: Date.now },
    validTill: {
      type: Date,
      default: () => {
        const nextYear = new Date();
        nextYear.setFullYear(nextYear.getFullYear() + 1);
        return nextYear;
      },
    },
    receiptNo: { type: String },
    lastPayment: {
      type: new Schema(
        {
          type: { type: String, enum: ["New Membership", "Renewal"] },
          paidAt: { type: Date },
          from: { type: Date },
          years: { type: Number },
          amount: { type: Number },
        },
        { _id: false }
      ),
    },
    certificateNo: { type: String },
    issued: { type: new Schema({ name: { type: String }, photoUrl: { type: String } }, { _id: false }) },
    metadata: { type: Schema.Types.Mixed, default: {} },
    /** Staff's checked English of answers given in another language. */
    englishTranslation: { type: { text: String, by: String, at: Date }, _id: false, default: undefined },
    passwordHash: { type: String, select: false },
    passwordSetAt: { type: Date },
    failedLogins: { type: Number, default: 0, select: false },
    loginLockedUntil: { type: Date, select: false },
  },
  { timestamps: true }
);

// High-performance compound indexes for directory listing and search
MemberSchema.index({ status: 1, validTill: 1, consentDisplay: 1 });
MemberSchema.index({ phone: 1 });
MemberSchema.index({ transactionId: 1 }, { sparse: true });
MemberSchema.index({ email: 1 });
MemberSchema.index({ category: 1, createdAt: -1 });
// Directory and admin list sort order.
MemberSchema.index({ annualFee: -1, createdAt: -1 });

export const Member = mongoose.model<IMember>("Member", MemberSchema);
