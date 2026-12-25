// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - tanstackStart, viteReact, tailwindcss, tsConfigPaths, cloudflare (build-only),
//     componentTagger (dev-only), VITE_* env injection, @ path alias, React/TanStack dedupe,
//     error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... } }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { siteTextPlugin } from "./site-text-plugin";

// The website's public address, for search engines and link previews. Vercel gives the project's main
// domain, so this follows a new domain; VITE_SITE_URL overrides it.
const mainDomain = process.env.VERCEL_PROJECT_PRODUCTION_URL;
process.env.VITE_SITE_URL ||= mainDomain ? `https://${mainDomain}` : "https://iwf-89zl.vercel.app";

// Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
// @cloudflare/vite-plugin builds from this — wrangler.jsonc main alone is insufficient.
export default defineConfig({
  vite: { plugins: [siteTextPlugin()] },
  cloudflare: process.env.VERCEL ? false : {},
  tanstackStart: {
    server: { entry: "server" },
    prerender: process.env.VERCEL ? {
      enabled: true,
      crawlLinks: true,
      autoSubfolderIndex: true,
      // "/donate?amount=…" is the donate page: built once, without a preselected amount.
      filter: (page: { path: string }) => !/[?#]/.test(page.path),
    } : undefined,
    // Page without content (app-shell.html) that the browser fills in. vercel.json opens patient pages with
    // it, as their addresses are not known at build time; scripts/finish-build.mjs makes 404.html of it.
    spa: process.env.VERCEL ? {
      enabled: true,
      maskPath: "/patients/app-shell",
      prerender: { outputPath: "/app-shell", crawlLinks: false },
    } : undefined,
  },
});


