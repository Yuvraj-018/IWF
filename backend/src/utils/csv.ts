/** One CSV cell: quotes inside are kept, and a text starting with = + - @ is not run as a formula by Excel. */
export function csvCell(value: unknown): string {
  if (typeof value === "number") return String(value);
  const text = String(value ?? "").replace(/"/g, '""');
  return `"${/^[=+\-@\t\r]/.test(text) ? `'${text}` : text}"`;
}

/** A whole CSV file. The mark at the start makes Excel read Hindi and other letters correctly. */
export function csvFile(header: string[], rows: unknown[][]): string {
  return "\uFEFF" + [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
}
