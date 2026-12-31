import { Request, Response, NextFunction } from "express";
import mongoose from "mongoose";
import { promisify } from "util";
import { brotliCompress, constants, gzip } from "zlib";
import { cacheMissLimiter } from "./rateLimiter.js";

/**
 * Short-lived copies of the public GET answers, to keep load on the server and the database low.
 *
 * - Only anonymous requests use the copies. Anything sent by a signed-in CMS user (Authorization header
 *   or ?token=) skips them entirely, so staff always see live data and drafts never leak.
 * - Each server instance keeps its own copy for at most MAX_TTL seconds; saves in the CMS call
 *   invalidateCache(tag), which makes that instance read again at once.
 * - Copies are kept as finished, compressed JSON, so answering from memory costs almost nothing.
 * - When a copy runs out, one request reads the database and the rest get the copy they had, or wait for
 *   that one answer when there is none.
 * - When the database fails or is slow, the last good copy is sent instead of an error.
 * - Browsers/CDN may reuse a response for a few seconds (s-maxage) and refresh it in the background,
 *   so a CMS change reaches every visitor within about a minute.
 */
const MAX_TTL_SECONDS = 60;
const CDN_SECONDS = 15;
const MAX_ENTRIES = 300;
/** A last good copy older than this is not shown any more, even when the database is down. */
const KEEP_MS = 24 * 60 * 60 * 1000;
/** How long a visitor waits for the database when there is an older copy to show. */
const PATIENCE_MS = 3_000;
/** How long others wait for the one request that is reading the database. */
const JOIN_MS = 20_000;
const SMALL = 1024;
/** Lists of people: after a change the older copy may hold somebody who asked to be hidden, so it is dropped. */
const DROP_AT_ONCE = new Set(["community", "members", "patients"]);

const packGzip = promisify(gzip);
const packBrotli = promisify(brotliCompress) as (b: Buffer, o: object) => Promise<Buffer>;

interface Entry {
  status: number;
  json: Buffer;
  packed: Partial<Record<"br" | "gzip", Promise<Buffer>>>;
  tag: string;
  savedAt: number;
  expires: number;
  /** Something changed in the CMS since: only shown when the database cannot answer. */
  outdated?: boolean;
}
const store = new Map<string, Entry>();
/** Reads under way, by address. Null when the answer could not be shared. */
const reading = new Map<string, { tag: string; answer: Promise<Entry | null> }>();
/** Counts the changes per tag, so an answer read before a change is not kept after it. */
const changes = new Map<string, number>();
const changesOf = (tag: string) => `${changes.get(tag) || 0}/${changes.get("all") || 0}`;

function isStaffRequest(req: Request): boolean {
  return Boolean(req.headers.authorization || req.query.token);
}

function lastCopy(key: string): Entry | undefined {
  const entry = store.get(key);
  if (entry && Date.now() - entry.savedAt > KEEP_MS) {
    store.delete(key);
    return undefined;
  }
  return entry;
}

/** Can this request be answered without the database? Then a database that is down must not hold it up. */
export function hasCopy(req: Request): boolean {
  return req.method === "GET" && !isStaffRequest(req) && Boolean(lastCopy(req.originalUrl));
}

function noStore(res: Response): void {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
}

async function send(req: Request, res: Response, entry: Entry, from: "HIT" | "MISS" | "STALE"): Promise<void> {
  const accepted = entry.json.length > SMALL ? req.acceptsEncodings(["br", "gzip"]) : false;
  let body = entry.json;
  let encoding = "";
  if (accepted === "br" || accepted === "gzip") {
    entry.packed[accepted] ||=
      accepted === "br"
        ? packBrotli(entry.json, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } })
        : packGzip(entry.json);
    try {
      body = await entry.packed[accepted]!;
      encoding = accepted;
    } catch {
      delete entry.packed[accepted];
    }
  }
  if (res.headersSent) return;
  if (entry.status === 200) {
    res.setHeader("Cache-Control", `public, max-age=0, s-maxage=${CDN_SECONDS}, stale-while-revalidate=45, stale-if-error=86400`);
  } else noStore(res);
  res.vary("Accept-Encoding");
  if (encoding) res.setHeader("Content-Encoding", encoding);
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Content-Length", body.length);
  res.setHeader("X-Cache", from);
  res.status(entry.status);
  res.end(body);
}

export function cacheResponse(durationSeconds: number = 60, tag: string = "general") {
  const ttlMs = Math.min(durationSeconds, MAX_TTL_SECONDS) * 1000;
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (req.method !== "GET" || isStaffRequest(req) || ttlMs <= 0) {
      noStore(res);
      next();
      return;
    }

    const key = req.originalUrl;
    const copy = lastCopy(key);
    if (copy && copy.expires > Date.now()) return send(req, res, copy, "HIT");

    // Database known to be away (app.ts is already reconnecting): nobody waits for it.
    if (copy && !copy.outdated && mongoose.connection.readyState !== 1) return send(req, res, copy, "STALE");

    const underWay = reading.get(key);
    if (underWay) {
      if (copy && !copy.outdated) return send(req, res, copy, "STALE");
      const patience = new Promise<null>((done) => setTimeout(done, copy ? PATIENCE_MS : JOIN_MS, null).unref());
      const answer = await Promise.race([underWay.answer, patience]);
      if (answer && (answer.status < 500 || !copy)) return send(req, res, answer, "HIT");
      if (copy) return send(req, res, copy, "STALE");
      next();
      return;
    }

    // Reading the database again and again (made-up addresses, one visitor) is limited; copies are not.
    if (!cacheMissLimiter.allows(req)) {
      if (copy) return send(req, res, copy, "STALE");
      cacheMissLimiter.refuse(req, res);
      return;
    }

    const before = changesOf(tag);
    let settle!: (entry: Entry | null) => void;
    const mine = { tag, answer: new Promise<Entry | null>((done) => (settle = done)) };
    reading.set(key, mine);
    const finish = (entry: Entry | null) => {
      if (reading.get(key) === mine) reading.delete(key);
      settle(entry);
    };

    let answered = false;
    const answer = (entry: Entry, from: "MISS" | "STALE") => {
      if (answered) return;
      answered = true;
      void send(req, res, entry, from).catch((err) => {
        console.error("cacheResponse: could not send:", err);
        if (!res.writableEnded) res.destroy();
      });
    };
    const slow = copy && setTimeout(() => answer(copy, "STALE"), PATIENCE_MS);
    slow?.unref();

    res.json = (body: unknown) => {
      if (slow) clearTimeout(slow);
      const now = Date.now();
      // After an answer was already sent, the status is no longer set by Express but still kept here.
      const entry: Entry = { status: res.statusCode, json: Buffer.from(JSON.stringify(body) ?? "null"), packed: {}, tag, savedAt: now, expires: now + ttlMs };
      if (entry.status === 200 && changesOf(tag) === before) {
        store.delete(key);
        if (store.size >= MAX_ENTRIES) {
          // Drop the oldest entry (Map keeps insertion order).
          const oldest = store.keys().next().value;
          if (oldest !== undefined) store.delete(oldest);
        }
        store.set(key, entry);
      }
      finish(entry);
      answer(entry.status >= 500 && copy ? copy : entry, entry.status >= 500 && copy ? "STALE" : "MISS");
      return res;
    };
    // Answered some other way than res.json: the others read for themselves.
    res.once("finish", () => finish(null));
    setTimeout(() => finish(null), JOIN_MS).unref();
    next();
  };
}

/** Read again after a change (e.g. a CMS save). "all" clears everything. */
export function invalidateCache(tag: string): void {
  changes.set(tag, (changes.get(tag) || 0) + 1);
  for (const [key, r] of reading) if (tag === "all" || r.tag === tag) reading.delete(key);
  if (tag === "all") {
    store.clear();
    return;
  }
  for (const [key, entry] of store) {
    if (entry.tag !== tag) continue;
    if (DROP_AT_ONCE.has(tag)) store.delete(key);
    else {
      entry.expires = 0;
      entry.outdated = true;
    }
  }
}
