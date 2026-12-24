import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import type { Plugin } from "vite";

/**
 * Virtual module "virtual:site-text": every piece of text written in the website's code.
 * The CMS page editor uses it to tell the site's own wording (editable there) from database content such
 * as news or patient names (edited in its own section). Loaded only while a page is open in the CMS.
 */
const ID = "virtual:site-text";
const DIRS = ["Pages", "components", "content", "routes"];

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", rsquo: "\u2019", lsquo: "\u2018",
  ldquo: "\u201c", rdquo: "\u201d", ndash: "\u2013", mdash: "\u2014", hellip: "\u2026", bull: "\u2022",
  middot: "\u00b7", larr: "\u2190", rarr: "\u2192", copy: "\u00a9", times: "\u00d7", check: "\u2713",
};
const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e: string) =>
    e[0] === "#"
      ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10))
      : (ENTITIES[e.toLowerCase()] ?? all),
  );
const tidy = (s: string) => s.replace(/\s+/g, " ").trim();

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? files(p) : /\.tsx?$/.test(e.name) ? [p] : [];
  });
}

export function collectSiteText(src: string): string[] {
  const found = new Set<string>();
  const add = (s: string) => {
    const t = tidy(s);
    // Code words (class names, ids, paths) are harmless extras: they never match text on the page.
    if (t.length > 1 && t.length < 3000 && /\p{L}/u.test(t)) found.add(t);
  };
  for (const file of DIRS.flatMap((d) => files(path.join(src, d)))) {
    const sf = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, false, ts.ScriptKind.TSX);
    const visit = (n: ts.Node): void => {
      if (ts.isImportDeclaration(n)) return;
      if (ts.isJsxAttribute(n) && ["className", "id", "d", "viewBox"].includes(n.name.getText(sf))) return;
      if (ts.isJsxText(n)) add(decode(n.text));
      else if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) add(decode(n.text));
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  return [...found];
}

export function siteTextPlugin(): Plugin {
  return {
    name: "site-text",
    resolveId: (id) => (id === ID ? `\0${ID}` : undefined),
    load: (id) =>
      id === `\0${ID}`
        ? `export default ${JSON.stringify(collectSiteText(path.join(import.meta.dirname, "src")))}`
        : undefined,
  };
}
