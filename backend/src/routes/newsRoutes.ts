import { Router } from "express";
import {
  listNewsEvents,
  getNewsEventBySlug,
  createNewsEvent,
  updateNewsEvent,
  deleteNewsEvent,
  newsWorkflow,
  listNewsVersions,
} from "../controllers/newsController.js";
import { cacheResponse } from "../middlewares/cache.js";
import { authenticate, optionalAuthenticate, requirePermission } from "../middlewares/rbac.js";

export const newsRouter = Router();

// Public News & Events (Preserved Exactly)
newsRouter.get("/", cacheResponse(180, "news"), optionalAuthenticate, listNewsEvents);
newsRouter.get("/:slug", cacheResponse(300, "news"), getNewsEventBySlug);

// Protected Admin Operations
newsRouter.post("/", authenticate, requirePermission("cms.news:create"), createNewsEvent);
newsRouter.put("/:id", authenticate, requirePermission("cms.news:edit"), updateNewsEvent);
newsRouter.post("/:id/workflow", authenticate, requirePermission("cms.news:view"), newsWorkflow);
newsRouter.get("/:id/versions", authenticate, requirePermission("cms.news:view"), listNewsVersions);
newsRouter.delete("/:id", authenticate, requirePermission("cms.news:delete"), deleteNewsEvent);
