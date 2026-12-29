const names = new Intl.DisplayNames(["en"], { type: "language" });

/** "ur" → "Urdu". */
export function languageName(code?: string): string {
  if (!code) return "English";
  try {
    return names.of(code) || code;
  } catch {
    return code;
  }
}
