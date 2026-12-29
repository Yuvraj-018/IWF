import { Translation } from "../models/Translation.js";
import { EMAIL_TEXTS } from "../config/emailTexts.js";

export const isLanguageCode = (v: unknown): v is string => typeof v === "string" && /^[a-z]{2,3}(-[A-Za-z]{2,8})?$/.test(v);

/** The language a form was filled in, as a code; English when it is missing or not one. */
export const formLanguage = (v: unknown): string => (isLanguageCode(v) ? v : "en");

export const tidyText = (s: string) => s.replace(/\s+/g, " ").trim();

/** A translation must repeat every "{}" of the English, or a name or number would disappear from the page. */
export function placeholdersMatch(source: string, text: string): boolean {
  const wanted = (source.match(/\{\}/g) || []).length;
  const given = text.match(/\{\d*\}/g) || [];
  if (given.length !== wanted) return false;
  const numbered = given.filter((g) => g !== "{}");
  if (!numbered.length) return true;
  return numbered.length === wanted && new Set(numbered).size === wanted && numbered.every((g) => Number(g.slice(1, -1)) >= 1 && Number(g.slice(1, -1)) <= wanted);
}

/** Approved wording for the website: [English, translated]. */
export async function reviewedTranslations(lang: string): Promise<[string, string][]> {
  const rows = await Translation.find({ lang, status: "reviewed" }).select("source text -_id").lean();
  return rows.map((r) => [r.source, r.text]);
}

const RTL = /^(ar|ur|fa|he|ps|sd|ckb|yi|dv|ug)$/;
const escapeRegex = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const KEYS = EMAIL_TEXTS.map((key) => ({ key, test: new RegExp(`^${key.split("{}").map(escapeRegex).join("(.+?)")}$`) })).sort(
  (a, b) => b.key.replace(/\{\}/g, "").length - a.key.replace(/\{\}/g, "").length
);
const matchKey = (text: string) => {
  for (const { key, test } of KEYS) {
    const m = test.exec(text);
    if (m) return { key, parts: m.slice(1) };
  }
  return null;
};

const decode = (s: string) => s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
const encode = (s: string) => s.replace(/&(?!#?\w+;)/g, "&amp;");

/** The email in the person's language, or as it is when any of its wording has no approved translation. */
export async function emailInLanguage<T extends { subject: string; html: string }>(email: T, lang?: string): Promise<T> {
  if (!lang || lang === "en" || !isLanguageCode(lang)) return email;
  const words = new Map(
    (await Translation.find({ lang, status: "reviewed", source: { $in: EMAIL_TEXTS } }).select("source text -_id").lean()).map((r) => [r.source, r.text])
  );
  if (!words.size) return email;
  let missing = false;
  const text = (raw: string): string => {
    const plain = tidyText(decode(raw));
    const found = plain && matchKey(plain);
    if (!found) return raw;
    const to = words.get(found.key);
    if (!to) {
      missing = true;
      return raw;
    }
    let next = 0;
    const done = to.replace(/\{(\d*)\}/g, (_m, n) => {
      const part = found.parts[n ? Number(n) - 1 : next++] ?? "";
      return words.get(part) ?? part;
    });
    return `${/^\s*/.exec(raw)![0]}${encode(done)}${/\s*$/.exec(raw)![0]}`;
  };
  const subject = decode(text(email.subject));
  const [head, ...bodyParts] = email.html.split("<body");
  let html = `<body${bodyParts.join("<body")}`.replace(/>([^<>]+)</g, (_m, t) => `>${text(t)}<`);
  if (missing) return email;
  html = head.replace('<html lang="en">', `<html lang="${lang}" dir="${RTL.test(lang) ? "rtl" : "ltr"}">`) + html;
  if (RTL.test(lang)) html = html.replace(/text-align: right/g, "text-align: left").replace(/border-left: 4px/g, "border-right: 4px");
  return { ...email, subject, html };
}
