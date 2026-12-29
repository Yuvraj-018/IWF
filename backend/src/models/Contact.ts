import mongoose, { Schema, Document } from "mongoose";

export const CONTACT_STATUSES = [
  "Unread",
  "Read",
  "Assigned",
  "In Progress",
  "Responded",
  "Resolved",
  "Closed",
  "Archived",
] as const;
export type ContactStatus = (typeof CONTACT_STATUSES)[number];

export interface IContact extends Document {
  name: string;
  email: string;
  phone: string;
  countryCode: string;
  subject?: string;
  message: string;
  enquiryType?: string;
  cityDistrict?: string;
  state?: string;
  pinCode?: string;
  preferredContactMethod?: string;
  regionalOfficeTarget?: string;
  referenceNumber?: string;
  source: "Quick Float Modal" | "Contact Page" | "Other";
  /** "Unread" is the spec's "New". "Read" is kept for older records. */
  status: ContactStatus;
  assignedTo?: string;
  internalNote?: string;
  respondedAt?: Date;
  resolvedAt?: Date;
  metadata?: Record<string, any>;
  preferredLanguage?: string;
  englishTranslation?: { text: string; by?: string; at?: Date };
  createdAt: Date;
  updatedAt: Date;
}

const ContactSchema = new Schema<IContact>(
  {
    name: { type: String, required: true },
    email: { type: String, required: true },
    phone: { type: String, required: true },
    countryCode: { type: String, default: "+91" },
    subject: { type: String },
    message: { type: String, required: true },
    enquiryType: { type: String },
    cityDistrict: { type: String },
    state: { type: String },
    pinCode: { type: String },
    preferredContactMethod: { type: String },
    regionalOfficeTarget: { type: String },
    referenceNumber: { type: String },
    source: {
      type: String,
      enum: ["Quick Float Modal", "Contact Page", "Other"],
      default: "Contact Page",
    },
    status: { type: String, enum: CONTACT_STATUSES, default: "Unread", index: true },
    assignedTo: { type: String },
    internalNote: { type: String, maxlength: 2000 },
    respondedAt: { type: Date },
    resolvedAt: { type: Date },
    metadata: { type: Schema.Types.Mixed, default: {} },
    /** Language the form was filled in, e.g. "ur". Choices are saved in English whatever it is. */
    preferredLanguage: { type: String, default: "en" },
    /** Staff's checked English of answers given in another language. */
    englishTranslation: { type: { text: String, by: String, at: Date }, _id: false, default: undefined },
  },
  { timestamps: true }
);

export const Contact = mongoose.model<IContact>("Contact", ContactSchema);
