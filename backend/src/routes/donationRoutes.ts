import { Router } from "express";
import {
  createManualDonation,
  getDonationByReceiptNo,
  listDonations,
  downloadReceiptPdf,
  resendReceiptEmail,
} from "../controllers/donationController.js";
import { authenticate, optionalAuthenticate, requirePermission } from "../middlewares/rbac.js";

export const donationRouter = Router();

// Recording a donation WITHOUT payment is staff-only. The website donates through Razorpay
// (/verify-payment), which checks the payment first. This was public before, which let anyone create a
// "Success" donation with a receipt, and so also a name for somebody else's mobile number.
// A second finance user approves the entry before a receipt is issued.
donationRouter.post("/", authenticate, requirePermission("finance.donation:create"), createManualDonation);
// Anyone may look a receipt up (masked); staff see the full record.
donationRouter.get("/:receiptNo", optionalAuthenticate, getDonationByReceiptNo);
// Staff, or the donor signed in to My Account.
donationRouter.get("/:receiptNo/pdf", optionalAuthenticate, downloadReceiptPdf);

// Protected Admin Finance Operations
donationRouter.post(
  "/manual",
  authenticate,
  requirePermission("finance.donation:create"),
  createManualDonation
);
donationRouter.get(
  "/",
  authenticate,
  requirePermission("finance.donation:view"),
  listDonations
);
donationRouter.post(
  "/:receiptNo/resend",
  authenticate,
  requirePermission("finance.receipt:edit"),
  resendReceiptEmail
);
