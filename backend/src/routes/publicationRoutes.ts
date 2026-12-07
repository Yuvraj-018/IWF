import { Router } from "express";
import {
  listPublications,
  getPublicationById,
  createPublication,
  updatePublication,
  deletePublication,
  setPublicationApproval,
} from "../controllers/publicationController.js";
import { cacheResponse } from "../middlewares/cache.js";
import { authenticate, optionalAuthenticate, requirePermission } from "../middlewares/rbac.js";

export const publicationRouter = Router();

// Public Publications & Dossiers (Preserved Exactly)
publicationRouter.get("/", cacheResponse(180, "publications"), optionalAuthenticate, listPublications);
publicationRouter.get("/:id", cacheResponse(300, "publications"), optionalAuthenticate, getPublicationById);

// Protected Admin Operations
publicationRouter.post("/", authenticate, requirePermission("cms.publication:create"), createPublication);
publicationRouter.put("/:id", authenticate, requirePermission("cms.publication:edit"), updatePublication);
publicationRouter.post("/:id/approval", authenticate, requirePermission("cms.publication:publish"), setPublicationApproval);
publicationRouter.delete("/:id", authenticate, requirePermission("cms.publication:delete"), deletePublication);
