/** Bills, cheques and other proofs of a finance entry: web links, or files uploaded to private storage. */
export function evidenceLinks(value: unknown): string[] {
  return (Array.isArray(value) ? value : [value])
    .filter((u): u is string => typeof u === "string")
    .map((u) => u.trim())
    .filter((u) => /^https?:\/\//.test(u) || /^\/api\/upload\/private\/islah\/finance\/[^?#]+$/.test(u))
    .slice(0, 10);
}
