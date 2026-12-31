import { Router, type NextFunction, type Response } from "express";
import { uploadMiddleware } from "../middlewares/upload.js";
import {
  uploadSingleFile,
  uploadMultipleFiles,
  deleteFile,
  getPrivateFile,
} from "../controllers/uploadController.js";
import { uploadRateLimiter } from "../middlewares/rateLimiter.js";
import { mayHandle } from "../services/applicationAccess.js";
import { authenticate, requireAnyPermission, requirePermission, type RbacRequest } from "../middlewares/rbac.js";

export const uploadRouter = Router();

// Single file upload (field: "file") - Used by Public Career & Application Wizard for resumes/documents
uploadRouter.post("/single", uploadRateLimiter, uploadMiddleware.single("file"), uploadSingleFile);

// Multiple files upload (field: "files", max 10 files) - Restricted to authenticated CMS admins
uploadRouter.post(
  "/multiple",
  authenticate,
  requirePermission("cms.media:create"),
  uploadMiddleware.array("files", 10),
  uploadMultipleFiles
);

/** Private files are for staff who may see applicants' documents. HR staff can open what came with a job application, community staff what volunteers and partners sent, finance staff bills and receipts. */
function mayOpenPrivateFile(req: RbacRequest, res: Response, next: NextFunction) {
  const fromPath = (req.params as Record<string, unknown>).filePath;
  const key = (Array.isArray(fromPath) ? fromPath.join("/") : String(fromPath || req.query.key || "")).replace(/^\/?(api\/upload\/private\/)?/, "");
  const kind = /^islah\/applications\/([a-z]+)\//.exec(key)?.[1];
  if (kind && !key.includes("..") && mayHandle(req.adminUser, "contact", kind)) return next();
  if (key.startsWith("islah/finance/") && !key.includes("..")) {
    return requireAnyPermission("finance.donation:view", "finance.expense:view")(req, res, next);
  }
  if (key.startsWith("islah/patients/") && !key.includes("..")) {
    return requireAnyPermission("cms.patient:edit", "cms.patient:publish", "cms.patient:view_pii")(req, res, next);
  }
  if (key.startsWith("members/") && !key.includes("..")) {
    return requireAnyPermission("membership.member:view_pii", "membership.application:view_pii")(req, res, next);
  }
  if (key.startsWith("donations/") && !key.includes("..")) {
    return requireAnyPermission("finance.donation:view_pii", "membership.application:view_pii")(req, res, next);
  }
  return requirePermission("membership.application:view_pii")(req, res, next);
}

// View/Download confidential document from islah-private-docs via expiring signed URL (Admin authenticated)
uploadRouter.get(
  "/private",
  authenticate,
  mayOpenPrivateFile,
  getPrivateFile
);
uploadRouter.get(
  "/private/*filePath",
  authenticate,
  mayOpenPrivateFile,
  getPrivateFile
);

// Delete file by publicId / key - Restricted to authenticated CMS admins
uploadRouter.delete("/", authenticate, requirePermission("cms.media:delete"), deleteFile);
uploadRouter.delete("/:publicId", authenticate, requirePermission("cms.media:delete"), deleteFile);
