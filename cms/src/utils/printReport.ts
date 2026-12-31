export const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export const rs = (n: number | undefined | null) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(n || 0);

export const onDay = (d: string | Date | undefined | null) => {
  const date = d ? new Date(d) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "–";
};

export function table(headings: string[], rows: unknown[][], right: number[] = []): string {
  if (!rows.length) return `<p class="none">No entries.</p>`;
  const cell = (tag: string) => (c: unknown, i: number) => `<${tag}${right.includes(i) ? ' class="r"' : ""}>${esc(c)}</${tag}>`;
  return `<table><thead><tr>${headings.map(cell("th")).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map(cell("td")).join("")}</tr>`).join("")}</tbody></table>`;
}

export const facts = (rows: Array<[string, unknown]>) =>
  `<dl>${rows.filter(([, v]) => v !== undefined && v !== null && v !== "").map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>`;

/**
 * Opens a report ready to print or save as PDF. The browser prints it, so Hindi and Urdu come out right.
 * `body` is HTML: put every value through esc(), table() or facts(). Returns false when the window was blocked.
 */
export function printReport(title: string, subtitle: string, body: string): boolean {
  const w = window.open("", "_blank");
  if (!w) return false;
  w.opener = null;
  w.document.write(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
    *{box-sizing:border-box} body{font:13px/1.5 "Noto Sans","Noto Sans Devanagari",system-ui,sans-serif;color:#0f172a;max-width:800px;margin:0 auto;padding:24px}
    header{display:flex;gap:14px;align-items:center;border-bottom:3px solid #f97316;padding-bottom:12px} header img{height:54px} header b{font-size:18px} header span{display:block;color:#475569;font-size:12px}
    h1{font-size:20px;margin:18px 0 2px} h2{font-size:14px;margin:20px 0 6px;border-bottom:1px solid #cbd5e1;padding-bottom:3px;break-after:avoid} p{margin:4px 0;white-space:pre-line;overflow-wrap:anywhere} .muted,.none{color:#64748b}
    table{width:100%;border-collapse:collapse;font-size:11.5px} th,td{border:1px solid #cbd5e1;padding:5px 7px;text-align:start;vertical-align:top;overflow-wrap:anywhere;white-space:pre-line} th{background:#f1f5f9} tr{break-inside:avoid} .r{text-align:end}
    dl{display:grid;grid-template-columns:1fr 1fr;gap:4px 20px;margin:0} dl div{display:flex;gap:8px} dt{color:#64748b;min-width:120px} dd{margin:0;font-weight:600;overflow-wrap:anywhere}
    .sign{display:flex;justify-content:space-between;margin-top:56px;break-inside:avoid} .sign div{width:210px;border-top:1px solid #475569;text-align:center;padding-top:4px;color:#475569}
    .print{position:fixed;top:12px;right:12px;padding:8px 16px;border:0;border-radius:8px;background:#f97316;color:#fff;font-weight:700;cursor:pointer} @page{margin:14mm} @media print{.print{display:none} body{padding:0}}
  </style></head><body><button class="print">Print / Save as PDF</button>
  <header><img src="${esc(window.location.origin)}/islah_logo.png" alt=""><div><b>ISLAH WELFARE FOUNDATION</b><span>Knowledge, Opportunity, A Better Future.</span></div></header>
  <h1>${esc(title)}</h1><p class="muted">${esc(subtitle)}</p>${body}
  <div class="sign"><div>Prepared by</div><div>Signature and seal</div></div></body></html>`);
  w.document.close();
  w.document.querySelector(".print")?.addEventListener("click", () => w.print());
  return true;
}
