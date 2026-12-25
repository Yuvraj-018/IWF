/**
 * Address of the public website, for links in receipts and emails. Set CLIENT_URL once the
 * foundation's own domain is connected; until then the links go to the address that works today.
 */
export function siteUrl(path = ""): string {
  const base = (process.env.CLIENT_URL || "https://iwf-89zl.vercel.app").trim().replace(/\/+$/, "");
  return `${base}${path}`;
}

/** The same address as printed text, without "https://". */
export const siteAddress = (path = "") => siteUrl(path).replace(/^https?:\/\//, "");
