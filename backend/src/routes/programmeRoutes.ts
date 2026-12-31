import { Router } from "express";
import { authenticate, requirePermission } from "../middlewares/rbac.js";
import {
  createInitiative,
  listInitiatives,
  updateInitiative,
  listInitiativeUpdates,
  listUpdates,
  createUpdate,
  editUpdate,
  submitUpdate,
  reviewUpdate,
  impactReport,
} from "../controllers/programmeController.js";

export const programmeRouter = Router();

programmeRouter.use(authenticate);
programmeRouter.get("/initiatives", requirePermission("programme.initiative:view"), listInitiatives);
programmeRouter.post("/initiatives", requirePermission("programme.initiative:create"), createInitiative);
programmeRouter.put("/initiatives/:id", requirePermission("programme.initiative:edit"), updateInitiative);

programmeRouter.get("/reports/impact", requirePermission("programme.impact:view"), impactReport);

// Periodic progress / impact updates with review and version history
programmeRouter.get("/updates", requirePermission("programme.impact:view"), listUpdates);
programmeRouter.get("/initiatives/:id/updates", requirePermission("programme.impact:view"), listInitiativeUpdates);
programmeRouter.post("/initiatives/:id/updates", requirePermission("programme.impact:create"), createUpdate);
programmeRouter.put("/updates/:updateId", requirePermission("programme.impact:edit"), editUpdate);
programmeRouter.post("/updates/:updateId/submit", requirePermission("programme.impact:submit"), submitUpdate);
programmeRouter.post("/updates/:updateId/review", requirePermission("programme.impact:approve"), reviewUpdate);
