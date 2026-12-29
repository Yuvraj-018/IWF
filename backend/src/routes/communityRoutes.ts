import { Router } from "express";
import { getCommunityDirectory, setDirectoryHidden } from "../controllers/communityController.js";
import { cacheResponse } from "../middlewares/cache.js";
import { authenticate, optionalAuthenticate, requireAnyPermission } from "../middlewares/rbac.js";

export const communityRouter = Router();

communityRouter.get("/directory", cacheResponse(60, "community"), optionalAuthenticate, getCommunityDirectory);
communityRouter.put("/directory/:id", authenticate, requireAnyPermission("membership.member:edit", "community.directory:edit"), setDirectoryHidden);
