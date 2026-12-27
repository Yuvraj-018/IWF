import { Router } from "express";
import {
  submitApplication,
  listApplications,
  updateApplicationStatus,
  getApplicationSummary,
  exportApplications,
} from "../controllers/applicationController.js";
import { formSubmissionLimiter } from "../middlewares/rateLimiter.js";
import { honeypotCheck } from "../middlewares/honeypot.js";
import { createTurnstileMiddleware } from "../middlewares/turnstile.js";
import { authenticate, requireAnyPermission } from "../middlewares/rbac.js";

export const applicationRouter = Router();

// Public Application Submission (Preserved Exactly)
applicationRouter.post(
  "/",
  formSubmissionLimiter,
  honeypotCheck,
  createTurnstileMiddleware({ action: "application" }),
  submitApplication
);

// Protected Admin Application Operations. HR staff ("cms.career_application") get job applications only.
const mayView = requireAnyPermission("membership.application:view", "cms.career_application:view");
applicationRouter.get("/", authenticate, mayView, listApplications);
applicationRouter.get("/summary", authenticate, mayView, getApplicationSummary);
applicationRouter.get("/export", authenticate, mayView, exportApplications);

applicationRouter.patch(
  "/:id/status",
  authenticate,
  requireAnyPermission("membership.application:review", "cms.career_application:review"),
  updateApplicationStatus
);
