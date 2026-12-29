import { Router } from "express";
import { authenticate, requireAnyPermission } from "../middlewares/rbac.js";
import { createPartnerAgreement, listPartnerAgreements } from "../controllers/partnerController.js";

export const partnerRouter = Router();

partnerRouter.use(authenticate);
partnerRouter.get("/", requireAnyPermission("membership.application:view", "community.partner:view"), listPartnerAgreements);
partnerRouter.post("/", requireAnyPermission("membership.application:review", "community.partner:edit"), createPartnerAgreement);
