/**
 * The website's languages. English is the master: every page is written in English and the other languages
 * are put over it (see translator.ts). Staff switch languages on or off, add new ones and set the default in
 * the CMS (Site-wide › Languages, setting "languages"); this list is what applies until they do.
 */
export interface SiteLanguage {
  /** Language code, e.g. "ur". */
  code: string;
  name: string;
  nativeName: string;
  dir: "ltr" | "rtl";
  /** Google Fonts family for this script; empty keeps the website's own font. */
  font: string;
  enabled: boolean;
  /** Show the translations that came with the website before staff have reviewed them. */
  showDrafts: boolean;
  /** Text without a translation is filled in by Google Translate; off, it stays in English. */
  autoFill: boolean;
}

const lang = (code: string, name: string, nativeName: string, font = "", dir: "ltr" | "rtl" = "ltr"): SiteLanguage => ({
  code, name, nativeName, dir, font, enabled: true, showDrafts: true, autoFill: true,
});

export const BUILT_IN_LANGUAGES: SiteLanguage[] = [
  lang("en", "English", "English"),
  lang("hi", "Hindi", "हिंदी", "Noto Sans Devanagari"),
  lang("ur", "Urdu", "اردو", "Noto Naskh Arabic", "rtl"),
  lang("ar", "Arabic", "العربية", "Noto Naskh Arabic", "rtl"),
  lang("bn", "Bengali", "বাংলা", "Noto Sans Bengali"),
  lang("ta", "Tamil", "தமிழ்", "Noto Sans Tamil"),
  lang("te", "Telugu", "తెలుగు", "Noto Sans Telugu"),
  lang("kn", "Kannada", "ಕನ್ನಡ", "Noto Sans Kannada"),
  lang("ml", "Malayalam", "മലയാളം", "Noto Sans Malayalam"),
  lang("mr", "Marathi", "मराठी", "Noto Sans Devanagari"),
  lang("pa", "Punjabi", "ਪੰਜਾਬੀ", "Noto Sans Gurmukhi"),
  lang("gu", "Gujarati", "ગુજરાતી", "Noto Sans Gujarati"),
  lang("or", "Odia", "ଓଡ଼ିଆ", "Noto Sans Oriya"),
];

export interface SavedLanguages {
  default?: string;
  list?: Partial<SiteLanguage>[];
}

/** The built-in languages with the CMS's changes and additions. English cannot be switched off. */
export function buildLanguages(saved?: SavedLanguages): SiteLanguage[] {
  const list = BUILT_IN_LANGUAGES.map((l) => ({ ...l, ...(saved?.list?.find((s) => s.code === l.code) || {}) }));
  for (const s of saved?.list || []) {
    if (s.code && !list.some((l) => l.code === s.code)) list.push({ ...lang(s.code, s.name || s.code, s.nativeName || s.name || s.code), ...s });
  }
  return list.filter((l) => l.enabled || l.code === "en");
}

const COOKIE = "islah_lang";

/** The visitor's own choice, if they have made one. */
export function chosenLanguage(): string | null {
  if (typeof document === "undefined") return null;
  const own = /(?:^|;\s*)islah_lang=([a-zA-Z-]{2,12})/.exec(document.cookie);
  if (own) return own[1];
  // A choice made before the website had its own translations.
  const earlier = /(?:^|;\s*)googtrans=\/en\/([a-zA-Z-]{2,12})/.exec(document.cookie);
  return earlier && earlier[1] !== "en" ? earlier[1] : null;
}

export function rememberLanguage(code: string) {
  document.cookie = `${COOKIE}=${code}; path=/; max-age=31536000; samesite=lax`;
  const host = window.location.hostname;
  for (const domain of ["", `; domain=${host}`, `; domain=.${host}`]) {
    document.cookie = `googtrans=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/${domain}`;
  }
}

/** The language on screen while a form is sent. */
export const formLanguage = () => (typeof document === "undefined" ? "en" : document.documentElement.lang || "en");

/** Language, direction and font of the whole page. */
export function applyDocumentLanguage(l: SiteLanguage) {
  const html = document.documentElement;
  html.lang = l.code;
  html.dir = l.dir;
  const id = "language-font";
  document.getElementById(id)?.remove();
  if (!l.font) {
    html.style.removeProperty("--font-language");
    return;
  }
  const link = document.createElement("link");
  link.id = id;
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(l.font).replace(/%20/g, "+")}:wght@400;500;600;700&display=swap`;
  document.head.appendChild(link);
  html.style.setProperty("--font-language", `"${l.font}"`);
}

/**
 * Runs before the page is drawn, so an Urdu or Arabic visitor does not see it turn round.
 * Only the direction and the language code; the words follow once the page is ready.
 */
export const EARLY_LANGUAGE_SCRIPT = `(function(){try{var m=/(?:^|;\\s*)islah_lang=([a-zA-Z-]{2,12})/.exec(document.cookie);if(m&&m[1]!=="en"){var h=document.documentElement;h.lang=m[1];if(/^(ar|ur|fa|he|ps|sd|ckb|yi|dv|ug)$/.test(m[1]))h.dir="rtl"}}catch(e){}})()`;
