import { Request, Response } from "express";
import { invalidateCache } from "../middlewares/cache.js";
import { logAudit } from "../services/auditService.js";
import { countRoles, loadDirectory, setPersonHidden } from "../services/communityDirectoryService.js";

/** People on the community pages. Signed-in staff also get hidden people and, with finance access, totals. */
export async function getCommunityDirectory(req: Request, res: Response): Promise<void> {
  try {
    const permissions = (req as any).adminUser?.permissionsSet as Set<string> | undefined;
    const can = (p: string) => Boolean(permissions?.has("*") || permissions?.has(p));
    const staff = can("membership.member:edit") || can("cms.settings:edit");
    const people = await loadDirectory(staff);
    const seesAmounts = can("finance.donation:view");
    res.json({
      success: true,
      data: seesAmounts ? people : people.map(({ totalDonated: _t, ...p }) => p),
      counts: countRoles(people),
    });
  } catch (error) {
    console.error("getCommunityDirectory error:", error);
    res.status(500).json({ success: false, message: "Could not load the community directory." });
  }
}

/** Staff: takes a member or donor off the community pages, or puts them back. Their own choice stays as it is. */
export async function setDirectoryHidden(req: Request, res: Response): Promise<void> {
  try {
    const id = String(req.params.id || "");
    const hidden = req.body?.hidden;
    if (typeof hidden !== "boolean") {
      res.status(400).json({ success: false, message: "Choose whether to show or hide this person." });
      return;
    }
    const name = await setPersonHidden(id, hidden);
    if (name === null) {
      res.status(404).json({ success: false, message: "This person is no longer on the community pages." });
      return;
    }
    invalidateCache("community");
    invalidateCache("settings");
    await logAudit({
      req,
      action: "community.directory:edit",
      resourceType: "community_directory",
      resourceId: id,
      reason: `${name} ${hidden ? "hidden from" : "shown on"} the community pages`,
    });
    res.json({ success: true, message: hidden ? "Hidden from the website." : "Shown on the website." });
  } catch (error) {
    console.error("setDirectoryHidden error:", error);
    res.status(500).json({ success: false, message: "Could not save. Please try again." });
  }
}
