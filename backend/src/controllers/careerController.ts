import { validationMessage } from "../utils/validationMessage.js";
import { Request, Response } from "express";
import { CareerOpening } from "../models/CareerOpening.js";
import { invalidateCache } from "../middlewares/cache.js";
import { escapeRegex } from "../utils/escapeRegex.js";
import { istDay } from "../utils/dateUtils.js";

/** The three CMS tabs. A role whose last date has passed leaves "active" by itself. */
const VIEWS = ["active", "deactivated", "archived"] as const;
type View = (typeof VIEWS)[number];

export function careerViewFilter(view: View): Record<string, any> {
  const today = istDay(new Date());
  if (view === "active") return { status: "Active", lastDate: { $gte: today } };
  if (view === "archived") return { status: "Archived" };
  return { $and: [{ $or: [{ status: { $in: ["Closed", "Draft"] } }, { status: "Active", lastDate: { $lt: today } }] }] };
}

export async function listCareerOpenings(req: Request, res: Response): Promise<void> {
  try {
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 6)); // 6 per lot
    const skip = (page - 1) * limit;

    let filter: any = {};
    const isAdmin = Boolean((req as any).adminUser); // verified by optionalAuthenticate

    // Visitors only ever see active roles whose last date has not passed.
    const view = VIEWS.find((v) => v === req.query.view);
    if (!isAdmin) {
      filter = careerViewFilter("active");
    } else if (view) {
      filter = careerViewFilter(view);
    } else if (req.query.status) {
      filter.status = req.query.status;
    }

    if (req.query.location && req.query.location !== "All") {
      filter.location = req.query.location;
    }
    if (req.query.department && req.query.department !== "All") {
      filter.department = req.query.department;
    }
    if (req.query.experienceBand && req.query.experienceBand !== "All") {
      filter.experienceBand = req.query.experienceBand;
    }
    if (req.query.search) {
      const q = escapeRegex(String(req.query.search).trim());
      filter.$or = [
        { title: { $regex: q, $options: "i" } },
        { department: { $regex: q, $options: "i" } },
        { summary: { $regex: q, $options: "i" } },
      ];
    }

    const open = careerViewFilter("active");
    const [openings, total, extra] = await Promise.all([
      CareerOpening.find(filter).sort({ order: 1, createdAt: -1 }).skip(skip).limit(limit),
      CareerOpening.countDocuments(filter),
      isAdmin
        ? Promise.all(VIEWS.map((v) => CareerOpening.countDocuments(careerViewFilter(v)))).then((n) => ({
            counts: Object.fromEntries(VIEWS.map((v, i) => [v, n[i]])),
          }))
        : // The website's filter lists hold only values that open roles really have.
          Promise.all([
            CareerOpening.distinct("location", open),
            CareerOpening.distinct("department", open),
            CareerOpening.distinct("experienceBand", open),
          ]).then(([locations, departments, experienceBands]) => ({
            filters: { locations, departments, experienceBands },
          })),
    ]);

    res.json({
      success: true,
      data: openings,
      pagination: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit) || 1,
      },
      ...extra,
    });
  } catch (error) {
    console.error("listCareerOpenings error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
}

export async function getCareerOpeningById(req: Request, res: Response): Promise<void> {
  try {
    const id = String(req.params.id);
    const opening = await CareerOpening.findOne({
      $or: [{ openingId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
    });

    if (!opening) {
      res.status(404).json({ success: false, message: "Career opening not found" });
      return;
    }

    res.json({ success: true, data: opening });
  } catch (error) {
    console.error("getCareerOpeningById error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
}

export async function createCareerOpening(req: Request, res: Response): Promise<void> {
  try {
    const body = req.body;
    if (!body.title || !body.department || !body.location || !body.lastDate) {
      res.status(400).json({ success: false, message: "Title, department, location and last date are required" });
      return;
    }

    const generatedSlug =
      body.openingId ||
      body.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "") +
      "-" +
      Date.now().toString().slice(-4);

    const newOpening = new CareerOpening({
      ...body,
      openingId: generatedSlug,
    });

    await newOpening.save();
    invalidateCache("careers");

    res.status(201).json({ success: true, message: "Career opening created successfully", data: newOpening });
  } catch (error: any) {
    const invalid = validationMessage(error);
    if (invalid) {
      res.status(400).json({ success: false, message: invalid });
      return;
    }
    console.error("createCareerOpening error:", error);
    res.status(500).json({ success: false, message: error.message || "Failed to create opening" });
  }
}

export async function updateCareerOpening(req: Request, res: Response): Promise<void> {
  try {
    const id = String(req.params.id);
    const updated = await CareerOpening.findOneAndUpdate(
      { $or: [{ openingId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }] },
      { $set: req.body },
      { returnDocument: 'after', runValidators: true }
    );

    if (!updated) {
      res.status(404).json({ success: false, message: "Career opening not found" });
      return;
    }

    invalidateCache("careers");
    res.json({ success: true, message: "Career opening updated successfully", data: updated });
  } catch (error: any) {
    const invalid = validationMessage(error);
    if (invalid) {
      res.status(400).json({ success: false, message: invalid });
      return;
    }
    console.error("updateCareerOpening error:", error);
    res.status(500).json({ success: false, message: error.message || "Failed to update opening" });
  }
}

export async function deleteCareerOpening(req: Request, res: Response): Promise<void> {
  try {
    const id = String(req.params.id);
    const deleted = await CareerOpening.findOneAndDelete({
      $or: [{ openingId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
    });

    if (!deleted) {
      res.status(404).json({ success: false, message: "Career opening not found" });
      return;
    }

    invalidateCache("careers");
    res.json({ success: true, message: "Career opening deleted successfully" });
  } catch (error) {
    console.error("deleteCareerOpening error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
}
