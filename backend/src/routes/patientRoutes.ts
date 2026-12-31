import { Router } from "express";
import {
  listPatients,
  getPatientBySlug,
  createPatient,
  updatePatient,
  deletePatient,
  restorePatient,
  listRecords,
  getRecord,
  openPublicDocument,
  requestClosing,
  withdrawClosing,
  reviewClosing,
  reopenPatient,
} from "../controllers/patientController.js";
import { cacheResponse } from "../middlewares/cache.js";
import { authenticate, requireAnyPermission, requirePermission } from "../middlewares/rbac.js";

export const patientRouter = Router();

// Every case on record, closed and removed ones too: for patient staff and those who read finance reports
const mayRead = requireAnyPermission("cms.patient:view", "finance.report:view");
patientRouter.get("/records", authenticate, mayRead, listRecords);
patientRouter.get("/records/:slug", authenticate, mayRead, getRecord);

// Public Patient Directory & Case Views (Preserved Exactly)
patientRouter.get("/", cacheResponse(180, "patients"), listPatients);
patientRouter.get("/:slug", cacheResponse(300, "patients"), getPatientBySlug);
patientRouter.get("/:slug/documents/:index", openPublicDocument);

// Protected Admin Operations
patientRouter.post("/", authenticate, requirePermission("cms.patient:create"), createPatient);
patientRouter.put("/:slug", authenticate, requirePermission("cms.patient:edit"), updatePatient);
patientRouter.delete("/:slug", authenticate, requirePermission("cms.patient:delete"), deletePatient);
patientRouter.post("/:slug/restore", authenticate, requirePermission("cms.patient:delete"), restorePatient);

// Closing a case: asked for by one person, approved by another
patientRouter.post("/:slug/close", authenticate, requirePermission("cms.patient:edit"), requestClosing);
patientRouter.post("/:slug/close/withdraw", authenticate, requirePermission("cms.patient:edit"), withdrawClosing);
patientRouter.post("/:slug/close/review", authenticate, requirePermission("cms.patient:publish"), reviewClosing);
patientRouter.post("/:slug/reopen", authenticate, requirePermission("cms.patient:publish"), reopenPatient);
