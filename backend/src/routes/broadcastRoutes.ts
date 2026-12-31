import { Router } from "express";
import { authenticate, requirePermission } from "../middlewares/rbac.js";
import { createBroadcast, getAudiences, listBroadcasts, sendBroadcast, sendTestBroadcast } from "../controllers/broadcastController.js";

export const broadcastRouter = Router();

broadcastRouter.use(authenticate);
broadcastRouter.get("/", requirePermission("comms.broadcast:view"), listBroadcasts);
broadcastRouter.get("/audiences", requirePermission("comms.broadcast:view"), getAudiences);
broadcastRouter.post("/", requirePermission("comms.broadcast:create"), createBroadcast);
broadcastRouter.post("/test", requirePermission("comms.broadcast:create"), sendTestBroadcast);
broadcastRouter.post("/:id/send", requirePermission("comms.broadcast:create"), sendBroadcast);
