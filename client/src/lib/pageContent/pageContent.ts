import { fetchSiteSettings } from "@/services/settingsService";

/**
 * Page text and photos edited in the CMS (Website Pages › Edit text & photos).
 *
 * Each page's changes are one setting, "page_text_<page>": { text: [[original, new]], images: [[file, url]] };
 * header, menu and footer are "page_text_site". The original wording stays in the code and is swapped in
 * the page after React has drawn it, so every section of every page can be edited without its own form.
 */
export interface PageContent {
  text?: Record<string, string>;
  images?: Record<string, string>;
}

export const SITE_SCOPE = "site";
const PREFIX = "page_text_";
/** Never touched: form values, code, drawings, and anything marked data-no-edit. */
const SKIP = "script,style,textarea,svg,option:not([value]),[contenteditable],[data-no-edit]";
const HINTS = "input[placeholder],textarea[placeholder]";

export const tidy = (s: string) => s.replace(/\s+/g, " ").trim();

/** Second addresses of the same page: an edit made on one shows on the other. */
const SAME_PAGE: Record<string, string> = {
  "/annual-reports": "/media/annual-reports",
  "/gallery": "/media/gallery",
  "/outcomes": "/media/outcomes",
  "/success-stories": "/media/success-stories",
  "/latest-updates": "/media/latest-updates",
  "/press-releases": "/media/press-releases",
  "/impact-statistics": "/media/impact-statistics",
  "/media/news-and-events": "/news-and-events",
  "/members-and-donors": "/about/community",
};

/** "/about/legal-status" → "about_legal_status". Keep in step with pageScope in the CMS. */
export function pageScope(pathname: string): string {
  const path = pathname.toLowerCase().replace(/\/+$/, "");
  // All patient pages share one set of wording; the patients themselves come from the database.
  const page = path.startsWith("/patients/") ? "/patients" : SAME_PAGE[path] || path;
  return page.replace(/^\/+|\/+$/g, "").replace(/[^a-z0-9]+/g, "_").slice(0, 48) || "home";
}

/** Header, menu, footer and floating buttons are marked data-site-part and are the same on every page. */
export const scopeOf = (el: Element) =>
  el.closest("[data-site-part]") ? SITE_SCOPE : pageScope(window.location.pathname);

/** Stable name of a picture built into the website: its file name without the build's hash. */
export function imageKey(src: string): string | null {
  const m = /\/assets\/(?:.*\/)?([^/?#]+)$/.exec(src.split(/[?#]/)[0]);
  if (!m) return null;
  const name = decodeURIComponent(m[1]);
  // Only the built site adds a hash; in development the file keeps its own name.
  return src.includes("/src/assets/") ? name : name.replace(/-[A-Za-z0-9_-]{8}(\.[a-z0-9]+)$/i, "$1");
}

let content: Record<string, PageContent> = {};
const seenText = new WeakMap<Text, { original: string; applied: string; scope: string }>();
const seenHint = new WeakMap<Element, { original: string; applied: string; scope: string }>();
const seenImage = new WeakMap<HTMLImageElement, { original: string; applied: string; scope: string }>();

/** The wording in the code for a piece of text on the page, whatever it reads now. */
export function originalText(node: Text): { original: string; scope: string } | null {
  const parent = node.parentElement;
  if (!parent || parent.closest(SKIP)) return null;
  const seen = seenText.get(node);
  if (seen && seen.applied === node.data) return seen;
  return { original: node.data, scope: scopeOf(parent) };
}

/** The grey hint inside an empty form box. */
export function originalHint(el: Element): { original: string; scope: string } | null {
  if (!el.matches(HINTS) || el.closest("[data-no-edit]")) return null;
  const now = el.getAttribute("placeholder") || "";
  const seen = seenHint.get(el);
  if (seen && seen.applied === now) return seen;
  return { original: now, scope: scopeOf(el) };
}

export function originalImage(img: HTMLImageElement): { original: string; scope: string } | null {
  if (img.closest("[data-no-edit]")) return null;
  const src = img.getAttribute("src") || "";
  const seen = seenImage.get(img);
  if (seen && seen.applied === src) return seen;
  return { original: src, scope: scopeOf(img) };
}

/**
 * The pages arrive ready-made from the server and React then takes them over part by part. A text changed
 * before that makes React throw the part away and draw it again, so those are left for a later pass.
 */
let waiting = false;
const takenOver = (el: Element | null) => {
  const yes = Boolean(el && Object.keys(el).some((k) => k.startsWith("__reactFiber$")));
  if (!yes) waiting = true;
  return yes;
};

function applyText(node: Text) {
  if (!node.data.trim()) return;
  if (!seenText.has(node) && !takenOver(node.parentElement)) return;
  const found = originalText(node);
  if (!found) return;
  const { original, scope } = found;
  const replacement = content[scope]?.text?.[tidy(original)];
  const next = replacement
    ? (/^\s*/.exec(original)?.[0] || "") + replacement + (/\s*$/.exec(original)?.[0] || "")
    : original;
  if (next !== original || seenText.has(node)) seenText.set(node, { original, applied: next, scope });
  if (next !== node.data) node.data = next;
}

function applyHint(el: Element) {
  if (!seenHint.has(el) && !takenOver(el)) return;
  const found = originalHint(el);
  if (!found) return;
  const { original, scope } = found;
  const next = content[scope]?.text?.[tidy(original)] || original;
  if (next !== original || seenHint.has(el)) seenHint.set(el, { original, applied: next, scope });
  if (next !== el.getAttribute("placeholder")) el.setAttribute("placeholder", next);
}

function applyImage(img: HTMLImageElement) {
  if (!seenImage.has(img) && !takenOver(img)) return;
  const found = originalImage(img);
  if (!found) return;
  const { original, scope } = found;
  const key = imageKey(original);
  const url = key ? content[scope]?.images?.[key] : undefined;
  const next = url && /^https:\/\//.test(url) ? url : original;
  if (next !== original || seenImage.has(img)) seenImage.set(img, { original, applied: next, scope });
  if (next !== img.getAttribute("src")) img.setAttribute("src", next);
}

function applyTo(root: Node) {
  if (root instanceof Text) return applyText(root);
  if (!(root instanceof Element)) return;
  if (root instanceof HTMLImageElement) return applyImage(root);
  if (root.matches(HINTS)) return applyHint(root);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  nodes.forEach(applyText);
  root.querySelectorAll("img").forEach(applyImage);
  root.querySelectorAll(HINTS).forEach(applyHint);
}

export function setContent(next: Record<string, PageContent>) {
  content = next;
  applyTo(document.body);
}
export const getContent = () => content;

/** Pairs, because the server drops object keys with a full stop in them. Older records kept an object. */
const toMap = (box: unknown): Record<string, string> =>
  Array.isArray(box) ? Object.fromEntries(box) : ((box || {}) as Record<string, string>);

function readContent(settings: Record<string, any>): Record<string, PageContent> {
  return Object.fromEntries(
    Object.entries(settings)
      .filter(([k, v]) => k.startsWith(PREFIX) && v && typeof v === "object")
      .map(([k, v]) => [k.slice(PREFIX.length), { text: toMap(v.text), images: toMap(v.images) }]),
  );
}

async function finishWaiting() {
  for (let tries = 0; waiting && tries < 60; tries++) {
    await new Promise((r) => setTimeout(r, 250));
    waiting = false;
    applyTo(document.body);
  }
}

let started = false;
export async function startPageContent() {
  if (started || typeof window === "undefined") return;
  started = true;
  const editing = window.parent !== window && new URLSearchParams(window.location.search).has("cms-edit");
  const settings = (await fetchSiteSettings()) as Record<string, any>;
  const saved = readContent(settings);
  // Nothing edited and not open in the CMS: visitors pay no cost.
  if (!editing && Object.keys(saved).length === 0) return;

  new MutationObserver((changes) => {
    for (const c of changes) {
      if (c.type === "childList") c.addedNodes.forEach(applyTo);
      else if (c.type === "characterData") applyTo(c.target);
      else applyTo(c.target);
    }
  }).observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["src", "placeholder"],
  });
  setContent(saved);
  void finishWaiting();
  if (editing) (await import("./editMode")).startEditMode(settings);
}
