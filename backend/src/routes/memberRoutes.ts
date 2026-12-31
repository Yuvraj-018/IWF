import { Router } from "express";
import {
  registerMember,
  checkMemberStatus,
  getMemberProfile,
  getMemberDetails,
  listMembers,
  sendMemberOtp,
  verifyMemberOtp,
  renewMember,
  toggleMemberVisibility,
  checkExistingMembership,
  lookupAccount,
} from "../controllers/memberController.js";
import {
  clearMemberPassword,
  memberPasswordLogin,
  myCardPhoto,
  myFormDetails,
  myMemberAccount,
  setMemberPassword,
  updateMyMemberProfile,
  updateMyPhoto,
} from "../controllers/memberAccountController.js";
import { uploadMiddleware } from "../middlewares/upload.js";
import { accountLookupLimiter, memberLoginLimiter, membershipCheckLimiter, uploadRateLimiter } from "../middlewares/rateLimiter.js";
import { createTurnstileMiddleware } from "../middlewares/turnstile.js";
import { otpSendNetworkLimiter, otpVerifyNetworkLimiter } from "../services/sharedRateLimit.js";
import { cacheResponse } from "../middlewares/cache.js";
import { authenticate, optionalAuthenticate, requirePermission } from "../middlewares/rbac.js";

export const memberRouter = Router();

// Direct enrolment / renewal WITHOUT payment is staff-only. The public site enrols and renews
// through Razorpay (/payments/verify-payment), which checks the payment first. These two were
// public before, which let anyone create an Active membership or extend one for free.
memberRouter.post("/", authenticate, requirePermission("membership.member:create"), registerMember);
memberRouter.post("/renew", authenticate, requirePermission("membership.member:edit"), renewMember);

// Public directory
memberRouter.get("/", cacheResponse(120, "members"), optionalAuthenticate, listMembers);

// Membership status portal: personal details need an OTP-issued member session (X-Member-Token)
// or a staff login. The OTP goes to the member's registered mobile via APITxT (and email).
memberRouter.get("/profile/:identifier", optionalAuthenticate, getMemberProfile);
memberRouter.get("/status/:memberNo", optionalAuthenticate, checkMemberStatus);
// Turnstile runs first, so a bot cannot use up the limits of real people.
memberRouter.post("/send-otp", createTurnstileMiddleware({ action: "member_otp" }), otpSendNetworkLimiter, sendMemberOtp);
// Membership form: stops an existing member from applying (and paying) for a second membership.
memberRouter.post("/check-existing", membershipCheckLimiter, checkExistingMembership);
// Donation and membership forms: one name per person (masked unless they are signed in).
memberRouter.post("/account-lookup", accountLookupLimiter, lookupAccount);
memberRouter.post("/verify-otp", otpVerifyNetworkLimiter, verifyMemberOtp);

// Member account (X-Member-Token from OTP or password sign-in)
memberRouter.post("/login", memberLoginLimiter, memberPasswordLogin);
memberRouter.get("/me", myMemberAccount);
// Any signed-in person, also a donor or applicant without membership.
memberRouter.get("/me/form-details", myFormDetails);
memberRouter.put("/me", updateMyMemberProfile);
memberRouter.post("/me/password", setMemberPassword);
memberRouter.post("/me/photo", uploadRateLimiter, uploadMiddleware.single("file"), updateMyPhoto);
memberRouter.delete("/me/photo", updateMyPhoto);
memberRouter.get("/me/card-photo", myCardPhoto);

// Protected Admin Member Visibility Management
memberRouter.get("/:id/details", authenticate, requirePermission("membership.member:view"), getMemberDetails);
memberRouter.delete("/:id/password", authenticate, requirePermission("membership.member:edit"), clearMemberPassword);
memberRouter.put("/:id/visibility", authenticate, requirePermission("membership.member:edit"), toggleMemberVisibility);
