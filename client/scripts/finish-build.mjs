/**
 * Last step of the website build on Vercel, after every page has been written to dist/client:
 *  - 404.html, sent with status 404 for addresses that do not exist;
 *  - sitemap.xml and the Sitemap line of robots.txt, from the pages that were really built and
 *    the site's own address.
 * Does nothing for builds without ready-made pages.
 */
import fs from "node:fs";
import path from "node:path";

const out = path.resolve("dist/client");
const shell = path.join(out, "app-shell.html");
if (!fs.existsSync(shell)) process.exit(0);

fs.copyFileSync(shell, path.join(out, "404.html"));

// The address the pages were built with (vite.config.ts).
const home = fs.readFileSync(path.join(out, "index.html"), "utf8");
const siteUrl = home.match(/rel="canonical" href="([^"]+?)\/?"/)?.[1];
if (!siteUrl) throw new Error("The home page has no canonical address.");

const pages = [];
(function walk(dir, url) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) walk(path.join(dir, entry.name), `${url}/${entry.name}`);
    else if (entry.name === "index.html") pages.push(url || "/");
  }
})(out, "");

// Personal pages: open to visitors, of no use in search results.
const listed = pages.filter((p) => !["/my-account", "/verify"].includes(p)).sort();
const xml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
fs.writeFileSync(
  path.join(out, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${listed.map((p) => `  <url><loc>${xml(siteUrl + p)}</loc></url>`).join("\n")}
</urlset>
`,
);
fs.appendFileSync(path.join(out, "robots.txt"), `\nSitemap: ${siteUrl}/sitemap.xml\n`);

console.log(`Site address ${siteUrl}: ${listed.length} pages in the sitemap, 404 page added.`);
