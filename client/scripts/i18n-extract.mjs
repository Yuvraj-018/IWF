/**
 * Writes public/i18n/en.json: every piece of English text in the website's code, by section. The CMS
 * (Site-wide › Languages) lists these for translation. Run after changing text on the website:
 *   npm run i18n
 * It also lists what each translation file still lacks, and any entry whose English no longer exists.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const CLIENT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(CLIENT, "src");
const OUT = path.join(CLIENT, "public/i18n");

/** First match wins. */
const SECTIONS = [
  [/^content\/(indiaDistricts|locations)/, "places"],
  [/^content\/countryNames/, null],
  [/^content\/policyContent|^Pages\/Policies|MembershipPolicyModal|-policy\.tsx$|routes\/(terms|disclaimer|code-of|policies)/, "legal"],
  [/^components\/layout|routes\/__root/, "navigation"],
  [/^Pages\/HomePage/, "homepage"],
  [/^utils|^services|^components\/forms\/(formRules|phone)/, "validation"],
  [/^components\/forms/, "forms"],
  [/^components\/membership\/Member(AccountPanel|shipStatus)|ProfilePhoto|MemberAccountPage|my-account/, "account"],
  [/^components\/membership|MembershipPage|routes\/membership/, "membership"],
  [/^components\/(donation|documents)|donat/i, "donation"],
  [/volunteer/i, "volunteer"],
  [/mentor/i, "mentor"],
  [/partner/i, "partnership"],
  [/sponsor/i, "sponsorship"],
  [/career/i, "careers"],
  [/contact/i, "contact"],
  [/verify/i, "verify"],
  [/campaign/i, "campaigns"],
  [/community/i, "community"],
  [/media|gallery|news|stories|outcomes|reports|press|updates|impact/i, "media"],
  [/^Pages\/AboutPage|routes\/about/, "about"],
  [/getinvolved|get-involved/i, "getInvolved"],
  [/^Pages|^routes\/programs|sectorCatalogue|healthcare/, "programmes"],
];
const sectionOf = (file) => {
  for (const [test, name] of SECTIONS) if (test.test(file)) return name;
  return "common";
};

const files = [];
(function walk(dir) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) {
      if (!/[\\/](ui|assets|i18n|pageContent)$/.test(p)) walk(p);
    } else if (/\.tsx?$/.test(f) && !/\.(gen|d)\.ts$|^server\.ts$|^TranslateButton/.test(f)) files.push(p);
  }
})(SRC);

const NOT_TEXT =
  /^(className|class|id|key|to|href|src|type|value|variant|size|method|action|htmlFor|target|rel|d|viewBox|fill|stroke\w*|as|side|align|mode|hash|autoComplete|inputMode|pattern|accept|loading|style|color|bg|accent|gradient|heightClass|waveFill|fieldKey|path|property|slug|code|statKey|tone|position|theme|textAnchor|fontFamily|transform|mapUrl|url|name|role|docKey|field)$/;
const tidy = (s) => s.replace(/\s+/g, " ").trim();
/** Style classes, file paths, setting names, key names: words only a program reads. */
const isCode = (s) =>
  (/[-:[]/.test(s) && s.split(" ").every((w) => /^[a-z0-9!:\-[\]%./#&_()=>*,'{}]+$/.test(w)) && /(^| )[a-z-]*([a-z]-\d|-\[|[a-z]:[a-z[])/.test(s)) ||
  /^\{\}[/.]|\.(jpg|png|pdf|webp|svg)$|\w_\{\}|^\w+_\w+$|^(?!IT|NO)[A-Z]{2}$|sans-serif|, serif$|^xM|^url\(|^text\/html|^\((max|min)-|^\(width|^(no)?index, follow|^@\w+$|^\d\w*AA$|^X-/.test(s) ||
  /^[a-z]+[-_]?\{\}(-\w+)?$|^[a-z]+\d+[A-Z]\w*$|^[A-Z][a-z]+[A-Z]\w*Error$|^\w*Error$/.test(s) ||
  /^(Arrow(Left|Right|Up|Down)|Backspace|Delete|Tab|Escape|Enter|End|Content-Type|DELETE|POST|PUT|PATCH|en-(IN|GB)|en_IN|\?\w+=\{\})$/.test(s);
const isText = (s) =>
  !isCode(s) &&
  /[A-Za-z]{2}/.test(s) &&
  s.length < 2000 &&
  !/^(https?:|\/|#|mailto:|tel:|data:|@\/|\.\/|\w+=)/.test(s) &&
  !/^[a-z0-9_\-./:[\]#%&=?,()]+$/.test(s) &&
  !/(^|\s)(flex|grid|block|px-|py-|p-\d|m[tblrxy]?-|text-(xs|sm|\[|slate|white)|bg-|border|rounded|hover:|w-|h-|from-|to-|via-)[\w[\]#/-]*(\s|$)/.test(s) &&
  !/^[a-z]+[A-Z]\w*$/.test(s) &&
  !/[\u0900-\u097f]|^\S+@\S+$|^www\.|^ISLAH-[A-Z{]/.test(s) &&
  !/^\{\}\W*$/.test(s);

const found = new Map();
for (const file of files) {
  const rel = path.relative(SRC, file).replace(/\\/g, "/");
  const section = sectionOf(rel);
  if (!section) continue;
  const add = (raw) => {
    const s = tidy(raw);
    if (!isText(s)) return;
    if (!found.has(s)) found.set(s, new Set());
    found.get(s).add(section);
  };
  const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const entities = { "&amp;": "&", "&nbsp;": " ", "&apos;": "'", "&rsquo;": "’", "&lsquo;": "‘", "&ldquo;": "“", "&rdquo;": "”", "&copy;": "©", "&quot;": '"', "&mdash;": "—", "&ndash;": "–", "&bull;": "•" };
  const plain = (s) => s.replace(/&\w+;/g, (e) => entities[e] ?? e);
  const words = (node) => {
    if (ts.isJsxText(node)) return plain(node.text).replace(/\s*\n\s*/g, node.text.trim() ? "\u0000" : "").replace(/^\u0000|\u0000$/g, "").replace(/\u0000/g, " ");
    if (ts.isJsxExpression(node) && node.expression) {
      if (ts.isStringLiteral(node.expression)) return node.expression.text;
      return ts.isIdentifier(node.expression) || ts.isPropertyAccessExpression(node.expression) || ts.isCallExpression(node.expression) || ts.isBinaryExpression(node.expression) || ts.isElementAccessExpression(node.expression) ? "{}" : null;
    }
    return null;
  };
  (function visit(node) {
    if (ts.isImportDeclaration(node) || ts.isTypeNode(node) || ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) return;
    if (ts.isJsxElement(node)) {
      // "Step {n} of {m}" is one sentence for the reader.
      const parts = node.children.map(words);
      if (parts.length > 1 && parts.every((p) => p !== null)) {
        add(parts.join(""));
        node.children.forEach((c) => !ts.isJsxText(c) && visit(c));
        visit(node.openingElement);
        return;
      }
    }
    if (ts.isJsxText(node)) return add(plain(node.text));
    if (ts.isJsxAttribute(node)) {
      if (NOT_TEXT.test(node.name.getText())) return;
      if (node.initializer && ts.isStringLiteral(node.initializer)) return add(plain(node.initializer.text));
    } else if (ts.isPropertyAssignment(node) && /^(id|key|to|href|src|type|slug|code|color|bg|icon|image|img|url|className|gradient|accent|path)$/.test(node.name.getText().replace(/["']/g, "")) && ts.isStringLiteralLike(node.initializer)) return;
    else if (ts.isCallExpression(node) && /console|^cn$|clsx|querySelector|createElement|getMedia|getItem|setItem|EventListener|createFileRoute|figure$|RegExp/.test(node.expression.getText())) return;
    else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return add(node.text);
    else if (ts.isTemplateExpression(node)) {
      add(node.head.text + node.templateSpans.map((s) => `{}${s.literal.text}`).join(""));
      node.templateSpans.forEach((s) => visit(s.expression));
      return;
    }
    ts.forEachChild(node, visit);
  })(source);
}

// The built-in languages, for the CMS.
const languages = [...fs.readFileSync(path.join(SRC, "lib/i18n/languages.ts"), "utf8").matchAll(/^  lang\("([^"]+)", "([^"]+)", "([^"]+)"(?:, "([^"]*)")?(?:, "(rtl|ltr)")?\),/gm)].map(
  ([, code, name, nativeName, font = "", dir = "ltr"]) => ({ code, name, nativeName, dir, font, enabled: true, showDrafts: true, autoFill: true }),
);
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, "languages.json"), JSON.stringify(languages, null, 1) + "\n");

// The wording of the emails is kept with the backend.
const emails = path.resolve(CLIENT, "../backend/src/config/emailTexts.ts");
const emailTexts = [];
if (fs.existsSync(emails)) {
  const source = ts.createSourceFile(emails, fs.readFileSync(emails, "utf8"), ts.ScriptTarget.Latest, true);
  (function visit(n) {
    if (ts.isStringLiteral(n)) emailTexts.push(n.text);
    ts.forEachChild(n, visit);
  })(source);
}

const en = {};
const put = (section, s) => (en[section] ??= []).push(s);
for (const [s, sections] of found) put(sections.size > 2 ? "common" : [...sections][0], s);
en.emails = emailTexts;
const order = ["common", "navigation", "homepage", "forms", "validation", "donation", "membership", "volunteer", "mentor", "partnership", "sponsorship", "careers", "contact", "account", "verify", "emails", "about", "getInvolved", "programmes", "campaigns", "community", "media", "legal", "places"];
const sorted = Object.fromEntries(order.filter((k) => en[k]).map((k) => [k, en[k]]));
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, "en.json"), JSON.stringify(sorted, null, 1) + "\n");
console.log("en.json:", order.map((k) => `${k} ${sorted[k]?.length ?? 0}`).join(", "));

const known = new Set(Object.values(sorted).flat());
for (const f of fs.readdirSync(OUT)) {
  if (!/^[a-z-]+\.json$/i.test(f) || f === "en.json" || f === "languages.json") continue;
  const entries = Object.values(JSON.parse(fs.readFileSync(path.join(OUT, f), "utf8"))).flatMap(Object.entries);
  const holes = (s) => (s.match(/\{\d*\}/g) || []).length;
  const broken = entries.filter(([k, v]) => holes(k) !== holes(v));
  const old = entries.filter(([k]) => !known.has(k));
  console.log(`${f}: ${entries.length} translated, ${known.size - (entries.length - old.length)} missing, ${old.length} no longer on the website`);
  if (process.argv.includes("--list")) old.forEach(([k]) => console.log("  not found:", k));
  if (broken.length) {
    console.error(`${f}: a part in {} is lost in:`, broken.map(([k]) => k));
    process.exitCode = 1;
  }
}
