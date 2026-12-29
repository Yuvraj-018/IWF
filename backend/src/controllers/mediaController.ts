import { Request, Response } from "express";
import { readPagination, paginationMeta } from "../utils/pagination.js";
import { escapeRegex } from "../utils/escapeRegex.js";
import { Media, MediaCategory, MediaType } from "../models/Media.js";
import { uploadToCloudinary, deleteFromCloudinary } from "../services/cloudinaryService.js";
import { uploadToR2, deleteFromR2 } from "../services/r2Service.js";
import { invalidateCache } from "../middlewares/cache.js";

export async function listMedia(req: Request, res: Response): Promise<void> {
  try {
    const { category, mediaType, tag, search, albumId, isCover } = req.query;
    const query: Record<string, any> = {};

    if (category && category !== "all") query.category = category;
    if (mediaType && mediaType !== "all") query.mediaType = mediaType;
    if (tag && tag !== "all") query.tags = tag;
    if (albumId) query.albumId = albumId;
    if (isCover !== undefined) query.isCover = isCover === "true";

    if (search) {
      const rx = { $regex: escapeRegex(String(search)), $options: "i" };
      query.$or = [
        { key: rx },
        { title: rx },
        { altText: rx },
        { tags: rx },
        { location: rx },
        { albumTitle: rx },
      ];
    }

    const paging = readPagination(req, { defaultLimit: 24, maxLimit: 100 });
    const finder = Media.find(query).sort({ order: 1, createdAt: -1 });
    const [items, total] = await Promise.all([
      paging ? finder.skip(paging.skip).limit(paging.limit) : finder,
      paging ? Media.countDocuments(query) : Promise.resolve(0),
    ]);

    // Also return a convenient key-to-URL map for the frontend to consume
    const keyMap: Record<string, string> = {};
    for (const item of items) {
      keyMap[item.key] = item.url;
    }

    res.json({
      success: true,
      count: items.length,
      data: items,
      keyMap,
      ...(paging ? { pagination: paginationMeta(paging, total) } : {}),
    });
  } catch (error: any) {
    console.error("listMedia error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
}

/** Every video added in the CMS is in the gallery, except the sample link the first setup saved. */
export const REAL_VIDEO = { mediaType: "video", videoUrl: { $regex: /^https?:\/\/(?!.*dQw4w9WgXcQ)/i } };

/**
 * Returns Gallery Media grouped into distinct Albums / Event Sections.
 * Each Album has a title, cover image, media count, and all related photos/videos.
 */
export async function listAlbums(req: Request, res: Response): Promise<void> {
  try {
    // Grouped in the database, so only the requested page of albums is read and sent.
    // ?page=&limit= pages through albums (newest first); without them every album is returned.
    const paging = readPagination(req, { defaultLimit: 12, maxLimit: 48 });
    const itemFields = ["_id", "key", "title", "url", "thumbnailUrl", "videoUrl", "caption", "mediaType", "tags", "isCover"];
    const grouped: any[] = [
      { $match: { $or: [{ category: "gallery" }, REAL_VIDEO] } },
      { $sort: { order: 1, createdAt: -1 } },
      {
        $group: {
          _id: { $ifNull: ["$albumId", "$key"] },
          albumTitle: { $first: { $ifNull: ["$albumTitle", { $ifNull: ["$title", "Gallery Event"] }] } },
          first: { $first: "$$ROOT" },
          cover: { $max: { $cond: ["$isCover", { $ifNull: ["$thumbnailUrl", "$url"] }, null] } },
          newest: { $max: "$createdAt" },
          count: { $sum: 1 },
          items: { $push: Object.fromEntries(itemFields.map((k) => [k, "$" + k])) },
        },
      },
      { $sort: { newest: -1, _id: 1 } },
    ];
    const rows = paging ? [{ $skip: paging.skip }, { $limit: paging.limit }] : [{ $match: {} }];
    const [result] = await Media.aggregate([...grouped, { $facet: { rows, total: [{ $count: "n" }] } }]);
    const total = result?.total?.[0]?.n || 0;
    const albums = (result?.rows || []).map((g: any) => ({
      albumId: g._id,
      albumTitle: g.albumTitle,
      coverUrl: g.cover || g.first.thumbnailUrl || g.first.url,
      mediaType: g.first.mediaType,
      videoUrl: g.first.videoUrl,
      date: g.first.date,
      location: g.first.location,
      count: g.count,
      items: g.items,
    }));

    res.json({
      success: true,
      count: albums.length,
      data: albums,
      ...(paging ? { pagination: paginationMeta(paging, total) } : {}),
    });
  } catch (error: any) {
    console.error("listAlbums error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
}

export async function getMediaByKey(req: Request, res: Response): Promise<void> {
  try {
    const rawKey = req.params.key;
    const key = Array.isArray(rawKey) ? rawKey[0] : rawKey;

    const item = await Media.findOne({ key });
    if (!item) {
      res.status(404).json({ success: false, message: `Media with key '${key}' not found` });
      return;
    }

    res.json({ success: true, data: item });
  } catch (error: any) {
    console.error("getMediaByKey error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
}

export async function upsertMedia(req: Request, res: Response): Promise<void> {
  try {
    const {
      key: incomingKey,
      title,
      category,
      mediaType,
      altText,
      caption,
      videoUrl,
      thumbnailUrl,
      location,
      date,
      tags,
      url,
      albumId,
      albumTitle,
      isCover,
      order,
      subHeading,
      ctaLink,
    } = req.body;
    const file = req.file;

    // Auto-generate key if not explicitly provided
    let key = incomingKey;
    if (!key || typeof key !== "string" || !key.trim()) {
      const cat = category || "general";
      const timestamp = Date.now();
      if (cat === "hero") {
        key = `hero-slide-${timestamp}`;
      } else if (cat === "gallery") {
        const cleanAlbum = (albumId || "event").toLowerCase().replace(/[^a-z0-9]/g, "-");
        key = `gallery-${cleanAlbum}-${timestamp.toString().slice(-6)}`;
      } else {
        key = `media-${cat}-${timestamp}`;
      }
    } else {
      key = key.trim();
    }

    let finalUrl = url;
    let publicId: string | undefined;
    let format: string | undefined;
    let bytes: number | undefined;

    // If a file was uploaded in the request, stream to Cloudflare R2 (or fallback to Cloudinary)
    if (file) {
      const folder = `islah/${category || "general"}`;
      if (process.env.CLOUDFLARE_R2_ACCESS_KEY_ID && process.env.CLOUDFLARE_ACCOUNT_ID) {
        const r2Result = await uploadToR2(file.buffer, {
          folder,
          originalName: file.originalname || `${key}.jpg`,
          isPrivate: false,
          // Certificates and documents placed on a page are public. In the general library a file named
          // like a PAN card stays private, but "company" or "expansion" is not one.
          isPublic:
            req.body.publish === "true" || !/(^|[^a-z])pan([ _-]?card)?([^a-z]|$)/i.test(file.originalname || ""),
          mimeType: file.mimetype,
        });
        finalUrl = r2Result.url;
        publicId = r2Result.key;
        bytes = r2Result.sizeBytes;
      } else {
        const uploadResult = await uploadToCloudinary(file.buffer, folder, key);
        finalUrl = uploadResult.secureUrl;
        publicId = uploadResult.publicId;
        format = uploadResult.format;
        bytes = uploadResult.bytes;
      }
    }

    // A file sent with a video is either the video itself or its cover picture.
    const isVideo = mediaType === "video";
    const fileIsVideo = Boolean(file?.mimetype?.startsWith("video/"));
    const playUrl = videoUrl || (isVideo && fileIsVideo ? finalUrl : undefined);
    const coverUrl = isVideo && file && !fileIsVideo ? finalUrl : thumbnailUrl;

    if (!finalUrl && !videoUrl) {
      res.status(400).json({
        success: false,
        message: "Either upload a file, provide an image 'url', or provide a 'videoUrl'",
      });
      return;
    }

    const parsedTags = Array.isArray(tags)
      ? tags
      : typeof tags === "string"
      ? tags.split(",").map((t: string) => t.trim()).filter(Boolean)
      : [];

    const item = await Media.findOneAndUpdate(
      { key },
      {
        title: title || key,
        category: (category as MediaCategory) || "general",
        mediaType: (mediaType as MediaType) || "photo",
        url: finalUrl || videoUrl,
        videoUrl: playUrl || undefined,
        thumbnailUrl: coverUrl || undefined,
        publicId,
        format,
        bytes,
        altText,
        caption,
        location: location || undefined,
        date: date || undefined,
        tags: parsedTags,
        albumId: albumId || undefined,
        albumTitle: albumTitle || undefined,
        isCover: isCover === true || isCover === "true",
        order: Number(order) || 0,
        subHeading: subHeading || undefined,
        ctaLink: ctaLink || undefined,
      },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );

    invalidateCache("media");
    res.status(200).json({
      success: true,
      message: `Media '${key}' saved successfully in CMS`,
      data: item,
    });
  } catch (error: any) {
    console.error("upsertMedia error:", error);
    res.status(500).json({ success: false, message: error.message || "Failed to save media" });
  }
}

export async function deleteAlbum(req: Request, res: Response): Promise<void> {
  try {
    const rawAlbumId = req.params.albumId;
    const albumId = Array.isArray(rawAlbumId) ? rawAlbumId[0] : rawAlbumId;

    if (!albumId) {
      res.status(400).json({ success: false, message: "albumId is required" });
      return;
    }

    const result = await Media.deleteMany({
      // A photo or video outside any album is listed as an album of its own, under its key.
      $or: [
        { albumId },
        { key: albumId, albumId: { $in: [null, ""] } },
        { key: { $regex: new RegExp(`^gallery-${escapeRegex(String(albumId))}-\\d+$`, "i") }, albumId: { $in: [null, ""] } },
      ],
    });

    invalidateCache("media");
    res.json({
      success: true,
      message: `Album '${albumId}' and all its photos (${result.deletedCount} items) deleted successfully`,
    });
  } catch (error: any) {
    console.error("deleteAlbum error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
}

export async function deleteMedia(req: Request, res: Response): Promise<void> {
  try {
    const rawKey = req.params.key;
    const key = Array.isArray(rawKey) ? rawKey[0] : rawKey;

    const item = await Media.findOne({ key });
    if (!item) {
      res.status(404).json({ success: false, message: "Media item not found" });
      return;
    }

    // Delete from storage if publicId exists
    if (item.publicId) {
      try {
        if (process.env.CLOUDFLARE_R2_ACCESS_KEY_ID && process.env.CLOUDFLARE_ACCOUNT_ID) {
          await deleteFromR2(item.publicId, false);
        } else {
          await deleteFromCloudinary(item.publicId);
        }
      } catch (storageErr) {
        console.warn("Could not delete asset from storage:", storageErr);
      }
    }

    await Media.deleteOne({ _id: item._id });

    invalidateCache("media");
    res.json({
      success: true,
      message: `Media item '${key}' deleted from CMS`,
    });
  } catch (error: any) {
    console.error("deleteMedia error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
}
