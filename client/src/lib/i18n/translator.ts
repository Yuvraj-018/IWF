import { apiRequest } from "@/services/apiClient";
import { type SiteLanguage } from "./languages";

/**
 * Looks up a piece of English text in the chosen language. In order:
 *  1. translations reviewed in the CMS (Site-wide › Languages);
 *  2. the file that comes with the website (public/i18n/<code>.json), unless the CMS hides unreviewed text;
 *  3. names of countries and dates, which the browser knows itself.
 * An address (it has a PIN code) is found whatever its commas and hyphens, as staff type it their own way.
 * The English text is the key, the same in every language. "{}" in a key stands for a part that varies:
 * "Step {} of {}" → "चरण {} / {}", or {1} and {2} where the order changes.
 */
const tidy = (s: string) => s.replace(/\s+/g, " ").trim();

interface Pattern {
  test: RegExp;
  to: string;
}

let current: SiteLanguage | null = null;
let words = new Map<string, string>();
let patterns: Pattern[] = [];
let addresses = new Map<string, string>();
let found = new Map<string, string | null>();

export const currentLanguage = () => current;

function addAll(entries: Iterable<[string, string]>) {
  for (const [from, to] of entries) if (from && to) words.set(tidy(from), to);
}

function buildPatterns() {
  patterns = [...words]
    .filter(([k]) => k.includes("{}") && k.replace(/\{\}|[^\p{L}]/gu, "").length >= 2)
    // The most exact wording first.
    .sort((a, b) => b[0].replace(/\{\}/g, "").length - a[0].replace(/\{\}/g, "").length)
    .map(([k, to]) => ({
      test: new RegExp(`^${k.split("{}").map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).reduce((all, p) => `${all}${/[a-z]$/.test(all) ? "((?:e?s)?| \\(.*?\\))" : "(.+?)"}${p}`)}$`),
      to,
    }));
}

const PIN = /\b\d{6}\b/;
const INDIA = /[\s,]*\bIndia\W*$/i;
/** "B-144, Okhla, Delhi-110025" and "B 144, Okhla, Delhi, 110025, India" are the same address. */
const addressKey = (s: string) => s.replace(INDIA, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

function localAddress(text: string): string | null {
  // "Administrative Office: B-144, Okhla …"
  const named = /^([^:,\d]{3,40}): (.+)$/.exec(text);
  const label = named && words.get(named[1]);
  if (label) {
    const rest = localAddress(named[2]);
    if (rest) return `${label}: ${rest}`;
  }
  const own = PIN.test(text) ? addresses.get(addressKey(text)) : undefined;
  if (!own) return null;
  const country = INDIA.test(text) && words.get("India");
  return country ? `${own}${current!.dir === "rtl" ? "\u060c" : ","} ${country}` : own;
}

function addCountries(code: string) {
  try {
    const en = new Intl.DisplayNames(["en"], { type: "region" });
    const own = new Intl.DisplayNames([code], { type: "region" });
    const A = 65;
    for (let i = 0; i < 26 * 26; i++) {
      const region = String.fromCharCode(A + Math.floor(i / 26), A + (i % 26));
      const name = en.of(region);
      const local = own.of(region);
      if (name && local && name !== region && name !== local && !words.has(name)) words.set(name, local);
    }
  } catch {
    // An older browser: country names stay in English.
  }
}

const flat = (file: Record<string, Record<string, string>>): [string, string][] => Object.values(file).flatMap((section) => Object.entries(section));

/** Loads a language. English, or null, turns translation off. */
export async function loadLanguage(l: SiteLanguage | null): Promise<void> {
  if (!l || l.code === "en") {
    current = null;
    words = new Map();
    addresses = new Map();
    patterns = [];
    found = new Map();
    return;
  }
  const [file, reviewed] = await Promise.all([
    l.showDrafts
      ? fetch(`/i18n/${l.code}.json`).then((r) => (r.ok ? r.json() : {})).catch(() => ({}))
      : {},
    apiRequest<{ data?: [string, string][] }>(`/translations/${l.code}`).then((r) => r.data || []).catch(() => [] as [string, string][]),
  ]);
  words = new Map();
  addAll(flat(file));
  addAll(reviewed);
  addresses = new Map([...words].filter(([k]) => PIN.test(k) && k.length < 160 && !k.includes("{}")).map(([k, to]) => [addressKey(k), to]));
  addCountries(l.code);
  buildPatterns();
  found = new Map();
  current = l;
}

const DATE = /^(\d{1,2} )?(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*,? \d{4}$/;

function localDate(text: string): string | null {
  if (!DATE.test(text)) return null;
  const day = /^\d/.test(text);
  const d = new Date(`${day ? "" : "1 "}${text.replace(",", "")}`);
  if (isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat(`${current!.code}-u-ca-gregory-nu-latn`, { ...(day && { day: "numeric" as const }), month: "long", year: "numeric" }).format(d);
}

/** Phone numbers, IDs and names inside a right-to-left sentence keep their own direction. */
const isolate = (part: string) => (current!.dir === "rtl" && /[A-Za-z0-9]/.test(part) ? `\u2068${part}\u2069` : part);

/** "18–24" and "+91 98116 33333" would be shown back to front between right-to-left words. */
const NUMBERS = /\+\d[\d\s-]{5,}\d|\d[\d.,]*(?:\s?[–\-/]\s?\d[\d.,]*)+/g;
const keepNumbers = (text: string) => (current!.dir === "rtl" ? text.replace(NUMBERS, "\u2066$&\u2069") : text);

function look(text: string): string | null {
  const exact = words.get(text);
  if (exact) return exact;
  const date = localDate(text);
  if (date) return date;
  const address = localAddress(text);
  if (address) return address;
  // "Full name *", "Email:" and "• Text" are the same words with a mark.
  const marked = /^([•★✓→\-–—*(“"']*\s*)(.*?)(\s*[*:?!.…)”"'→]*)$/s.exec(text);
  if (marked && (marked[1] || marked[3])) {
    const inner = words.get(marked[2]);
    if (inner) return marked[1] + inner + marked[3];
  }
  for (const p of patterns) {
    const m = p.test.exec(text);
    if (!m) continue;
    let next = 0;
    return p.to.replace(/\{(\d*)\}/g, (_all, n) => {
      const part = m[n ? Number(n) : ++next] ?? "";
      // The English plural ("field" + "s") has no place in another language.
      if (/^(e?s)?$/.test(part)) return "";
      return words.get(tidy(part)) ?? localDate(part) ?? isolate(part);
    });
  }
  return null;
}

/** The organisation's name in the reader's letters, wherever it stands in a sentence. Not in IDs ("ISLAH-MEN-…") or addresses. */
export const withOwnName = (text: string) => {
  const name = words.get("ISLAH");
  return name ? text.replace(/(?<![\w@/.–-])islah(?![\w@/–-]|\.\w)/gi, name) : text;
};

/** The text in the chosen language, or null when there is no translation. */
export function translate(text: string): string | null {
  if (!current) return null;
  const key = tidy(text);
  if (!/\p{L}/u.test(key)) return keepNumbers(key) === key ? null : keepNumbers(key);
  let result = found.get(key);
  if (result === undefined) {
    result = look(key);
    if (result) result = withOwnName(result);
    if (result && current.dir === "rtl") result = keepNumbers(result.replace(/[→←]/g, (a) => (a === "→" ? "←" : "→")));
    if (found.size > 5000) found = new Map();
    found.set(key, result);
  }
  return result;
}
