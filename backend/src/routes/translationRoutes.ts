import { Router } from "express";
import { getTranslations, listTranslations, saveEnglishTranslation, saveTranslations } from "../controllers/translationController.js";
import { cacheResponse } from "../middlewares/cache.js";
import { authenticate, requirePermission } from "../middlewares/rbac.js";

export const translationRouter = Router();

translationRouter.put("/records/:kind/:id", authenticate, saveEnglishTranslation);
translationRouter.get("/:lang", cacheResponse(60, "translations"), getTranslations);
translationRouter.get("/:lang/all", authenticate, requirePermission("cms.settings:view"), listTranslations);
translationRouter.put("/:lang", authenticate, requirePermission("cms.settings:edit"), saveTranslations);
