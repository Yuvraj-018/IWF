import { Request, Response } from "express";
import { z } from "zod";
import { financeDashboardService } from "../services/financeDashboardService.js";

const dashboardOverviewQuerySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  interval: z.enum(["daily", "weekly", "monthly"]).optional().default("monthly"),
  workAreaId: z.string().max(5).optional(),
  initiativeId: z.string().max(40).optional(),
  office: z.string().max(5).optional(),
});

const OVERVIEW_TTL_MS = 60_000;
const overviewCache = new Map<string, { at: number; data: unknown }>();

export async function getDashboardOverview(req: Request, res: Response): Promise<void> {
  try {
    const parseResult = dashboardOverviewQuerySchema.safeParse(req.query);
    if (!parseResult.success) {
      res.status(400).json({
        success: false,
        message: "Invalid query parameters",
        errors: parseResult.error.issues,
      });
      return;
    }

    const { from, to, interval } = parseResult.data;
    const pick = (v?: string) => (v && v !== "all" ? v : undefined);
    const scope = {
      workAreaId: pick(parseResult.data.workAreaId),
      initiativeId: pick(parseResult.data.initiativeId),
      office: pick(parseResult.data.office),
    };
    // The overview runs several aggregations; staff opening the page repeatedly reuse one result.
    const cacheKey = JSON.stringify([from, to, interval, scope]);
    const cached = overviewCache.get(cacheKey);
    let overviewData: unknown;
    if (cached && Date.now() - cached.at < OVERVIEW_TTL_MS) {
      overviewData = cached.data;
    } else {
      overviewData = await financeDashboardService.getOverviewData({ from, to, interval, ...scope });
      if (overviewCache.size > 50) overviewCache.clear();
      overviewCache.set(cacheKey, { at: Date.now(), data: overviewData });
    }

    res.status(200).json({
      success: true,
      data: overviewData,
    });
  } catch (error: any) {
    console.error("getDashboardOverview error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to aggregate financial dashboard overview",
      error: error.message || "Internal server error",
    });
  }
}

