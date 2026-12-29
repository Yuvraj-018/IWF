import { Router } from "express";
import { authenticate, requireAnyPermission } from "../middlewares/rbac.js";
import { createVolunteerTask, listVolunteerTasks } from "../controllers/volunteerController.js";

export const volunteerRouter = Router();

volunteerRouter.use(authenticate);
volunteerRouter.get("/", requireAnyPermission("membership.application:view", "community.volunteer:view"), listVolunteerTasks);
volunteerRouter.post("/", requireAnyPermission("membership.application:review", "community.volunteer:edit"), createVolunteerTask);
