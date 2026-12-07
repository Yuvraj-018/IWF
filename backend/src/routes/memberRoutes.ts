import { Router } from "express";
import {
  registerMember,
  checkMemberStatus,
  getMemberProfile,
  listMembers,
  sendMemberOtp,
  verifyMemberOtp,
  renewMember,
  toggleMemberVisibility,
} from "../controllers/memberController.js";
import { otpRateLimiter } from "../middlewares/rateLimiter.js";
import { cacheResponse } from "../middlewares/cache.js";
import { authenticate, optionalAuthenticate, requirePermission } from "../middlewares/rbac.js";

export const memberRouter = Router();

// Direct enrolment / renewal WITHOUT payment is staff-only. The public site enrols and renews
// through Razorpay (/payments/verify-payment), which checks the payment first. These two were
// public before, which let anyone create an Active membership or extend one for free.
memberRouter.post("/", authenticate, requirePermission("membership.member:create"), registerMember);
memberRouter.post("/renew", authenticate, requirePermission("membership.member:edit"), renewMember);

// Public lookups
memberRouter.get("/", cacheResponse(120, "members"), optionalAuthenticate, listMembers);
memberRouter.get("/profile/:identifier", getMemberProfile);
memberRouter.get("/status/:memberNo", checkMemberStatus);
memberRouter.post("/send-otp", otpRateLimiter, sendMemberOtp);
memberRouter.post("/verify-otp", verifyMemberOtp);

// Protected Admin Member Visibility Management
memberRouter.put("/:id/visibility", authenticate, requirePermission("membership.member:edit"), toggleMemberVisibility);
