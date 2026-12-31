import { nameFrom, nameSentence, spellName } from "./personName";
import { currentLanguage } from "./translator";

/**
 * What a person types in Hindi, Urdu or another script is saved in English, so lists, filters, receipts and cards
 * read the same whatever language the form was filled in. Google Translate makes the English in a hidden frame
 * (public/translate-frame.html); the person's own words go with the form as "typed", for staff to compare.
 * People's names keep their sound, not their meaning (see personName.ts).
 * Mobile numbers, emails, PAN, IDs, links and files are never handed over.
 */
const FOREIGN = /[^\p{Script=Latin}\P{L}]/u;
export const isForeign = (text: unknown): text is string => typeof text === "string" && FOREIGN.test(text);

const PRIVATE = /phone|mobile|whatsapp|email|url$|website|token|pan$|aadhaar|password|signature|^pin|^id$|^documents$|^resume$|^typed$|filename$/i;
/** Answers that are a person's name. With an organisation in the form, `displayName` may be the organisation. */
const PERSON = /^(name|fullName|contactName|repName|declRepName|fatherName|donorName|donorDisplayName|patientName|displayName)$/;
const ORGANISATION = /^(org|legal|company|institution|organi[sz]ation|displayOrg)/i;
const SCRIPTS: [RegExp, string, string[]][] = [
  [/\p{Script=Devanagari}/u, "hi", ["hi", "mr", "ne", "sa"]],
  [/\p{Script=Arabic}/u, "ur", ["ur", "ar", "fa", "ps", "sd", "ckb"]],
  [/\p{Script=Bengali}/u, "bn", ["bn", "as"]],
  [/\p{Script=Tamil}/u, "ta", []],
  [/\p{Script=Telugu}/u, "te", []],
  [/\p{Script=Kannada}/u, "kn", []],
  [/\p{Script=Malayalam}/u, "ml", []],
  [/\p{Script=Gurmukhi}/u, "pa", []],
  [/\p{Script=Gujarati}/u, "gu", []],
  [/\p{Script=Oriya}/u, "or", []],
];

/** The language a text was typed in: the page's own when it uses this script, otherwise the script's main one. */
function sourceOf(text: string): string {
  const page = currentLanguage()?.code || "";
  for (const [script, main, others] of SCRIPTS) if (script.test(text)) return others.includes(page) ? page : main;
  return page && page !== "en" ? page : "auto";
}

const known = new Map<string, string>();
const tidy = (s: string) => s.replace(/\s+/g, " ").trim();
const lines = (text: string) => text.split("\n").map(tidy);

/** The English of a text, or null while there is none. */
export function englishOf(text: string): string | null {
  const whole = known.get(tidy(text));
  if (whole) return whole;
  const out = lines(text).map((l) => (isForeign(l) ? (known.get(l) ?? null) : l));
  return out.some((l) => l === null) ? null : out.join("\n");
}

/** The person's own spelling, for example of their name. */
export const setEnglish = (text: string, english: string) => {
  if (tidy(english) && !isForeign(english)) known.set(tidy(text), tidy(english));
  else known.delete(tidy(text));
};

interface Helper {
  frame: HTMLIFrameElement;
  ready: Promise<void>;
  waiting: Map<number, (html: string) => void>;
}
const helpers = new Map<string, Helper>();
let nextId = 1;

function helperFor(from: string): Helper {
  const open = helpers.get(from);
  if (open) return open;
  const frame = document.createElement("iframe");
  const waiting: Helper["waiting"] = new Map();
  const ready = new Promise<void>((resolve) => {
    window.addEventListener("message", (e) => {
      if (e.source !== frame.contentWindow || e.origin !== window.location.origin) return;
      if (e.data?.type === "islah-translate-ready") resolve();
      if (e.data?.type === "islah-translated") waiting.get(Number(e.data.id))?.(String(e.data.html));
    });
  });
  frame.src = `/translate-frame.html?l=en&from=${from}`;
  frame.title = "";
  frame.tabIndex = -1;
  frame.setAttribute("aria-hidden", "true");
  frame.setAttribute("data-no-edit", "");
  frame.style.cssText = "position:fixed;left:0;bottom:0;width:600px;height:300px;border:0;opacity:0;pointer-events:none;z-index:-1";
  document.body.appendChild(frame);
  const helper = { frame, ready, waiting };
  helpers.set(from, helper);
  return helper;
}

/** Fetches the English of these texts, `names` being people's names. Never fails and never takes longer than `ms`. */
export async function fetchEnglish(texts: string[], names: string[] = [], ms = 8000): Promise<void> {
  const bySource = new Map<string, Set<string>>();
  // Sentence sent to Google -> the name in it.
  const people = new Map<string, string>();
  for (const name of names.map(tidy)) {
    if (!isForeign(name) || known.has(name)) continue;
    const from = sourceOf(name);
    const sentence = nameSentence(name, from);
    people.set(sentence, name);
    bySource.set(from, (bySource.get(from) || new Set()).add(sentence));
  }
  for (const text of texts) {
    if (!isForeign(text) || known.has(tidy(text)) || names.includes(text)) continue;
    for (const line of lines(text)) {
      if (!isForeign(line) || known.has(line)) continue;
      const from = sourceOf(line);
      bySource.set(from, (bySource.get(from) || new Set()).add(line));
    }
  }
  if (!bySource.size) return;
  const work = [...bySource].map(async ([from, set]) => {
    const items = [...set];
    const { frame, ready, waiting } = helperFor(from);
    await ready;
    const id = nextId++;
    const html = await new Promise<string>((resolve) => {
      waiting.set(id, resolve);
      frame.contentWindow?.postMessage({ type: "islah-translate", id, items: items.map((t) => [t]) }, window.location.origin);
    });
    waiting.delete(id);
    // Parsed as an inert document: only its text is read.
    const parts = new DOMParser().parseFromString(html, "text/html").querySelectorAll("p");
    items.forEach((item, i) => {
      const answer = tidy(parts[i]?.textContent || "");
      const name = people.get(item);
      if (name) {
        if (!known.has(name)) known.set(name, nameFrom(name, isForeign(answer) ? "" : answer));
        return;
      }
      const english = answer;
      if (english && !isForeign(english) && !known.has(item)) known.set(item, english);
    });
  });
  await Promise.race([Promise.all(work), new Promise((r) => setTimeout(r, ms))]);
  // Without an answer from Google a name can still be spelt out.
  for (const name of people.values()) if (!known.has(name) && spellName(name)) known.set(name, spellName(name));
}

type Visit = (text: string, path: string[]) => string;
function walk(value: any, visit: Visit, path: string[] = []): any {
  if (typeof value === "string") return isForeign(value) ? visit(value, path) : value;
  if (Array.isArray(value)) return value.map((v) => walk(v, visit, path));
  if (!value || Object.getPrototypeOf(value) !== Object.prototype) return value;
  // Answers in groups first: their names say more than the summary fields next to them.
  const keys = Object.keys(value).sort((a, b) => Number(typeof value[b] === "object") - Number(typeof value[a] === "object"));
  const changed: Record<string, any> = {};
  for (const k of keys) changed[k] = PRIVATE.test(k) ? value[k] : walk(value[k], visit, /^(formData|metadata)$/.test(k) ? path : [...path, k]);
  return Object.fromEntries(Object.keys(value).map((k) => [k, changed[k]]));
}

/**
 * The form with every typed answer in English; the original words go into `typed` in its `box` (formData or
 * metadata). An answer Google gave no English for stays as typed. `wait: false` only uses what is known already.
 */
export async function inEnglish<T extends object>(form: T, box: "formData" | "metadata" | null, { wait = true } = {}): Promise<T> {
  if (typeof document === "undefined") return form;
  const texts: string[] = [];
  const people = new Set<string>();
  const organisations = new Set<string>();
  walk(form, (t, path) => {
    const key = path[path.length - 1] || "";
    texts.push(t);
    if (ORGANISATION.test(key)) organisations.add(t);
    else if (PERSON.test(key)) people.add(t);
    return t;
  });
  if (!texts.length) return form;
  if (wait) await fetchEnglish(texts, [...people].filter((t) => !organisations.has(t)));
  const typed: Record<string, string> = {};
  const seen = new Set<string>();
  const english = walk(form, (text, path) => {
    const found = englishOf(text);
    if (found === null) return text;
    if (!seen.has(text)) typed[path.join(" ")] = text;
    seen.add(text);
    return found;
  });
  if (box && seen.size) english[box] = { ...english[box], typed: { ...english[box]?.typed, ...typed } };
  return english;
}
