import { fetchSiteSettings } from "@/services/settingsService";
import { alreadyFilled, autoFill, startAutoFill } from "@/lib/i18n/autoFill";
import { applyDocumentLanguage, buildLanguages, chosenLanguage, type SiteLanguage } from "@/lib/i18n/languages";
import { currentLanguage, loadLanguage, translate, withOwnName } from "@/lib/i18n/translator";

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
const settled = new WeakSet<Element>();
const takenOver = (el: Element | null) => {
  if (!el) return false;
  if (settled.has(el)) return true;
  const key = Object.keys(el).find((k) => k.startsWith("__reactFiber$"));
  // React marks an element when it first reads it, but may still start that part again. Only when nothing
  // above it is waiting to be placed or taken over (React's own test, flags 2 and 4096) is the part finished.
  let fiber = key ? (el as any)[key] : null;
  let yes = Boolean(fiber);
  if (fiber && !fiber.alternate) for (; fiber && yes; fiber = fiber.return) if (fiber.flags & 4098) yes = false;
  if (yes) settled.add(el);
  else {
    waiting = true;
    if (watching) void finishWaiting();
  }
  return yes;
};

/** Not translated: what a visitor typed, issued documents, phone numbers, emails and web addresses. */
const FIXED = "script,style,textarea,svg,option:not([value]),[contenteditable],.notranslate,[translate=no]";
/** People's own details: only words the website knows ("Yes", "Bihar") are translated, nothing goes to Google. */
const PERSONAL = "[data-personal]";
const INLINE = new Set(["A", "B", "STRONG", "I", "EM", "U", "SPAN", "SMALL", "MARK", "CODE", "SUP", "SUB"]);

const outerSpace = (s: string, inner: string) => (/^\s*/.exec(s)?.[0] || "") + inner.trim() + (/\s*$/.exec(s)?.[0] || "");

/** The English wording a text shows: the CMS's edit, or what is written in the code. */
function englishOf(node: Text): { original: string; scope: string; english: string } | null {
  const parent = node.parentElement;
  if (!parent) return null;
  const seen = seenText.get(node);
  const { original, scope } = seen && seen.applied === node.data ? seen : { original: node.data, scope: scopeOf(parent) };
  const edit = parent.closest(SKIP) ? undefined : content[scope]?.text?.[tidy(original)];
  return { original, scope, english: edit ? outerSpace(original, edit) : original };
}

/** "Step {n} of {m}" is several texts for React and one sentence for the reader. */
function sentenceOf(node: Text): Text[] {
  const parts = [...(node.parentElement?.childNodes || [])];
  return parts.every((p) => p instanceof Text || p instanceof Comment) ? parts.filter((p): p is Text => p instanceof Text) : [node];
}

/**
 * A sentence with links or bold words in it: its pieces in order, plain text at even places and the words inside
 * a link or bold text at odd ones. Null when the text stands on its own.
 */
function piecesOf(node: Text): { nodes: (Text | null)[]; at: number } | null {
  let block = node.parentElement;
  while (block && INLINE.has(block.tagName) && block.parentElement && (INLINE.has(block.parentElement.tagName) || [...block.parentElement.childNodes].some((n) => n instanceof Text && n.data.trim()))) {
    block = block.parentElement;
  }
  if (!block || !block.children.length) return null;
  const nodes: (Text | null)[] = [null];
  for (const child of block.childNodes) {
    if (child instanceof Comment) continue;
    if (child instanceof Text) {
      if (nodes.length % 2 === 0) nodes.push(null);
      if (nodes[nodes.length - 1]) return null;
      nodes[nodes.length - 1] = child;
    } else if (child instanceof HTMLElement && INLINE.has(child.tagName) && child.childNodes.length === 1 && child.firstChild instanceof Text && !child.matches(FIXED)) {
      if (nodes.length % 2 === 0) nodes.push(null);
      nodes.push(child.firstChild);
    } else return null;
  }
  const at = nodes.indexOf(node);
  return at >= 0 && nodes.filter((n) => n && englishOf(n)?.english.trim()).length > 1 ? { nodes, at } : null;
}

/** Google reads "Md." and "Er." as letters ("M.D."), so names go to it in full. */
const inFull = (english: string) => english.replace(/\bEr\.(?= [A-Z])/g, "Engineer").replace(/\bMd\.?(?= [A-Z])/g, "Mohammad");
const filledIn = (english: string) => {
  const text = autoFill([tidy(inFull(english))])?.[0];
  return text ? withOwnName(text) : null;
};

/** The text in the visitor's language; null leaves it in English. */
function inLanguage(nodes: Text[], english: string): string | null {
  const own = translate(english);
  const parent = nodes[0].parentElement!;
  const personal = parent.closest(PERSONAL);
  if (personal) {
    if (own !== null) return own;
    const known = (text: string) => translate(text) ?? alreadyFilled(tidy(inFull(text)));
    const list = english.split(", ").map(known);
    return known(english) ?? (list.every((w) => w !== null) ? list.join(document.documentElement.dir === "rtl" ? "\u060c " : ", ") : null);
  }
  const auto = autoFillOn;
  const pieces = nodes.length === 1 && auto ? piecesOf(nodes[0]) : null;
  if (pieces) {
    const words = pieces.nodes.map((n) => (n ? englishOf(n)!.english : ""));
    // Every piece has a translation of its own: those were written to be read together. The organisation's name
    // is known everywhere, and its place in the sentence depends on the language ("Welcome to ISLAH").
    if (words.every((w) => !/\p{L}/u.test(w) || (translate(w) !== null && !/^\s*islah\s*$/i.test(w)))) return own;
    const filled = autoFill(words.map(inFull));
    if (filled && filled.every((f, i) => pieces.nodes[i] || !f.trim())) return withOwnName(filled[pieces.at]);
    if (filled === undefined) return own;
  }
  if (own !== null || !auto || !/\p{L}{2}/u.test(english) || /^\s*\S*(@|:\/\/|www\.)\S*\s*$/.test(english)) return own;
  return filledIn(english);
}

function applyText(node: Text) {
  const parent = node.parentElement;
  if (!parent || (!node.data.trim() && !seenText.has(node))) return;
  if (!seenText.has(node) && !takenOver(parent)) return;
  const nodes = currentLanguage() && !parent.closest(FIXED) ? sentenceOf(node) : [node];
  const found = nodes.map((n) => englishOf(n)!);
  const next = found.map((f) => f.english);
  if (currentLanguage() && !parent.closest(FIXED)) {
    const sentence = next.join("");
    const translated = /\p{L}/u.test(sentence) ? inLanguage(nodes, sentence) : translate(sentence);
    if (translated !== null) next.forEach((_, i) => (next[i] = i === 0 ? outerSpace(sentence, translated) : ""));
  }
  nodes.forEach((n, i) => {
    const { original, scope } = found[i];
    if (next[i] !== original || seenText.has(n)) seenText.set(n, { original, applied: next[i], scope });
    if (next[i] !== n.data) n.data = next[i];
  });
}

/** The hint in an empty box (which the CMS can edit too), and the labels read out by screen readers. */
function applyHint(el: Element) {
  if (!seenHint.has(el) && !takenOver(el)) return;
  const found = originalHint(el);
  if (!found) return;
  const { original, scope } = found;
  const english = content[scope]?.text?.[tidy(original)] || original;
  const next = el.closest(".notranslate") ? english : translate(english) ?? (autoFillOn && /\p{L}{2}/u.test(english) ? filledIn(english) : null) ?? english;
  if (next !== original || seenHint.has(el)) seenHint.set(el, { original, applied: next, scope });
  if (next !== el.getAttribute("placeholder")) el.setAttribute("placeholder", next);
}

const LABELS = ["title", "aria-label", "alt"];
const seenLabel = new WeakMap<Element, Record<string, { original: string; applied: string }>>();
function applyLabels(el: Element) {
  if (el.closest(FIXED) || (!seenLabel.has(el) && (!currentLanguage() || !takenOver(el)))) return;
  const seen = seenLabel.get(el) || {};
  for (const name of LABELS) {
    const now = el.getAttribute(name);
    if (!now) continue;
    const original = seen[name]?.applied === now ? seen[name].original : now;
    const next = translate(original) ?? original;
    seen[name] = { original, applied: next };
    if (next !== now) el.setAttribute(name, next);
  }
  seenLabel.set(el, seen);
}

/** The browser tab's title. */
let seenTitle = { original: "", applied: "" };
function applyTitle() {
  const now = document.title;
  const original = seenTitle.applied === now ? seenTitle.original : now;
  const next = translate(original) ?? original;
  seenTitle = { original, applied: next };
  if (next !== now) document.title = next;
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

const LABELLED = LABELS.map((l) => `[${l}]`).join(",");

function applyTo(root: Node) {
  if (root instanceof Text) return applyText(root);
  if (!(root instanceof Element)) return;
  if (root.matches(LABELLED)) applyLabels(root);
  if (root instanceof HTMLImageElement) return applyImage(root);
  if (root.matches(HINTS)) return applyHint(root);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  nodes.forEach(applyText);
  root.querySelectorAll("img").forEach(applyImage);
  root.querySelectorAll(HINTS).forEach(applyHint);
  root.querySelectorAll(LABELLED).forEach(applyLabels);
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

let finishing = false;
async function finishWaiting() {
  if (finishing) return;
  finishing = true;
  for (let tries = 0; waiting && tries < 60; tries++) {
    await new Promise((r) => setTimeout(r, tries < 20 ? 100 : 400));
    waiting = false;
    applyTo(document.body);
  }
  finishing = false;
}

/** Watches the page, so that whatever React draws next gets the edited wording and the visitor's language. */
let watching = false;
function watch() {
  if (watching) return;
  watching = true;
  new MutationObserver((changes) => {
    for (const c of changes) {
      if (c.type !== "childList") {
        if (c.type === "attributes" && LABELS.includes(c.attributeName!)) applyLabels(c.target as Element);
        else applyTo(c.target);
        continue;
      }
      c.addedNodes.forEach(applyTo);
      // Part of a sentence went away: the rest is read again.
      if ([...c.removedNodes].some((n) => n instanceof Text)) c.target.childNodes.forEach((n) => n instanceof Text && applyText(n));
    }
  }).observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["src", "placeholder", ...LABELS],
  });
  new MutationObserver(applyTitle).observe(document.head, { subtree: true, childList: true, characterData: true });
  void finishWaiting();
}

let autoFillOn = false;
let languages: SiteLanguage[] = buildLanguages();
export const siteLanguages = () => languages;

let shown: { language: string; done: Promise<void> } | null = null;

/** Shows the page in a language. The English wording is kept, so any language can be chosen next. */
export function showLanguage(code: string): Promise<void> {
  const chosen = languages.find((l) => l.code === code) || languages[0];
  const language = JSON.stringify(chosen);
  if (shown?.language !== language) shown = { language, done: show(chosen) };
  return shown.done;
}

async function show(chosen: SiteLanguage) {
  await loadLanguage(chosen);
  autoFillOn = Boolean(currentLanguage()?.autoFill);
  startAutoFill(autoFillOn ? chosen.code : null, () => applyTo(document.body));
  applyDocumentLanguage(chosen);
  if (currentLanguage()) watch();
  if (watching) {
    applyTo(document.body);
    applyTitle();
    void finishWaiting();
  }
  window.dispatchEvent(new CustomEvent("islahLanguageChange", { detail: chosen.code }));
}

let started = false;
export async function startPageContent() {
  if (started || typeof window === "undefined") return;
  started = true;
  const editing = window.parent !== window && new URLSearchParams(window.location.search).has("cms-edit");
  // A returning visitor's language does not wait for the settings.
  const chosen = editing ? "en" : chosenLanguage();
  if (chosen && chosen !== "en") void showLanguage(chosen);
  const settings = (await fetchSiteSettings()) as Record<string, any>;
  languages = buildLanguages(settings.languages);
  const wanted = chosen || (editing ? "en" : settings.languages?.default || "en");
  const now = currentLanguage()?.code || "en";
  const target = languages.find((l) => l.code === wanted);
  // Switched off, added or changed in the CMS since the built-in list.
  if ((target?.code || "en") !== now || settings.languages) await showLanguage(target?.code || "en");
  else window.dispatchEvent(new CustomEvent("islahLanguageChange", { detail: now }));
  const saved = readContent(settings);
  // Nothing edited, in English and not open in the CMS: visitors pay no cost.
  if (!editing && Object.keys(saved).length === 0) return;
  watch();
  setContent(saved);
  void finishWaiting();
  if (editing) (await import("./editMode")).startEditMode(settings);
}
