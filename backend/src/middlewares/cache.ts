import { Request, Response, NextFunction } from "express";

/**
 * Short-lived response cache for public GET endpoints, to keep load on the database low.
 *
 * - Only anonymous requests are cached. Anything sent by a signed-in CMS user (Authorization header
 *   or ?token=) skips the cache entirely, so staff always see live data and drafts never leak.
 * - Each server instance keeps its own copy for at most MAX_TTL seconds; saves in the CMS call
 *   invalidateCache(tag), which drops that instance's entries at once.
 * - Browsers/CDN may reuse a response for a few seconds (s-maxage) and refresh it in the background,
 *   so a CMS change reaches every visitor within about a minute.
 */
const MAX_TTL_SECONDS = 60;
const CDN_SECONDS = 15;
const MAX_ENTRIES = 300;

interface Entry {
  status: number;
  body: unknown;
  expires: number;
  tag: string;
}
const store = new Map<string, Entry>();

function isStaffRequest(req: Request): boolean {
  return Boolean(req.headers.authorization || req.query.token);
}

function noStore(res: Response): void {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
}

export function cacheResponse(durationSeconds: number = 60, tag: string = "general") {
  const ttlMs = Math.min(durationSeconds, MAX_TTL_SECONDS) * 1000;
  return (req: Request, res: Response, next: NextFunction): void => {
    if (req.method !== "GET" || isStaffRequest(req) || ttlMs <= 0) {
      noStore(res);
      next();
      return;
    }

    const key = `${tag}:${req.originalUrl}`;
    const hit = store.get(key);
    res.setHeader("Cache-Control", `public, max-age=0, s-maxage=${CDN_SECONDS}, stale-while-revalidate=45`);
    if (hit && hit.expires > Date.now()) {
      res.setHeader("X-Cache", "HIT");
      res.status(hit.status).json(hit.body);
      return;
    }

    res.setHeader("X-Cache", "MISS");
    const originalJson = res.json.bind(res);
    res.json = (body: unknown) => {
      if (res.statusCode === 200) {
        if (store.size >= MAX_ENTRIES) {
          // Drop the oldest entry (Map keeps insertion order).
          const oldest = store.keys().next().value;
          if (oldest !== undefined) store.delete(oldest);
        }
        store.set(key, { status: 200, body, expires: Date.now() + ttlMs, tag });
      }
      return originalJson(body);
    };
    next();
  };
}

/** Drop cached responses for a tag (e.g. after a CMS save). "all" clears everything. */
export function invalidateCache(tag: string): void {
  if (tag === "all") {
    store.clear();
    return;
  }
  for (const [key, entry] of store) if (entry.tag === tag) store.delete(key);
}
