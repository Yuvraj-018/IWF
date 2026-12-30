import { useEffect, useRef, useState, useCallback } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Check } from "lucide-react";
import { rememberLanguage } from "@/lib/i18n/languages";
import { showLanguage, siteLanguages } from "@/lib/pageContent/pageContent";

/** The language the page is shown in. English until the visitor's own language has loaded. */
export function useCurrentLanguage(): string {
  const [lang, setLang] = useState("en");
  useEffect(() => {
    const onChange = (e: Event) => setLang((e as CustomEvent<string>).detail || "en");
    setLang(document.documentElement.lang || "en");
    window.addEventListener("islahLanguageChange", onChange);
    return () => window.removeEventListener("islahLanguageChange", onChange);
  }, []);
  return lang;
}

// ─── 文A icon ─────────────────────────────────────────
export function TranslateIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M12.87 15.07l-2.54-2.51.03-.03A17.52 17.52 0 0014.07 6H17V4h-7V2H8v2H1v1.99h11.17C11.5 7.92 10.44 9.75 9 11.35 8.07 10.32 7.3 9.19 6.69 8h-2c.73 1.63 1.73 3.17 2.98 4.56l-5.09 5.02L4 19l5-5 3.11 3.11.76-2.04zM18.5 10h-2L12 22h2l1.12-3h4.75L21 22h2l-4.5-12zm-2.62 7l1.62-4.33L19.12 17h-3.24z"/>
    </svg>
  );
}

// ─── Inline Translate Button (Header Pill & Dropdown Matching Screenshot) ─────
export function TranslateButton({
  className = "",
  isFloating = false,
}: {
  className?: string;
  isFloating?: boolean;
}) {
  const currentLang = useCurrentLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const dropdownMenuRef = useRef<HTMLDivElement>(null);
  const [menuCoords, setMenuCoords] = useState<{ top: number; left: number; width: number; maxHeight: number }>({
    top: 0,
    left: 0,
    width: 220,
    maxHeight: 320,
  });

  const updatePosition = useCallback(() => {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;

    let top = rect.bottom + 6;
    let maxHeight = Math.min(360, spaceBelow - 16);

    // If bottom space is constrained (< 180px) and top space has more room, flip above
    if (spaceBelow < 180 && spaceAbove > spaceBelow) {
      const calculatedHeight = Math.min(360, spaceAbove - 16);
      top = Math.max(12, rect.top - calculatedHeight - 6);
      maxHeight = calculatedHeight;
    }

    // Safeguard width and left positioning so it NEVER gets cut off on mobile screens
    const menuWidth = Math.min(230, window.innerWidth - 24);
    // Align menu's right edge with button's right edge, but clamp left between 12px and (window.innerWidth - menuWidth - 12px)
    let left = rect.right - menuWidth;
    if (left < 12) left = 12;
    if (left + menuWidth > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - menuWidth - 12);
    }

    setMenuCoords({
      top,
      left,
      width: menuWidth,
      maxHeight: Math.max(140, maxHeight),
    });
  }, []);

  useEffect(() => {
    if (!isOpen) return;

    updatePosition();

    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        buttonRef.current &&
        !buttonRef.current.contains(target) &&
        dropdownMenuRef.current &&
        !dropdownMenuRef.current.contains(target)
      ) {
        setIsOpen(false);
      }
    };

    const handleScrollOrResize = () => {
      updatePosition();
    };

    document.addEventListener("mousedown", handleOutsideClick);
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [isOpen, updatePosition]);

  const languages = siteLanguages();
  const selectLanguage = (code: string) => {
    setIsOpen(false);
    rememberLanguage(code);
    void showLanguage(code);
  };

  const activeLangObj = languages.find((l) => l.code === currentLang) || languages[0];

  return (
    <div className="notranslate relative inline-block text-start" translate="no">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => {
          if (!isOpen) updatePosition();
          setIsOpen((prev) => !prev);
        }}
        className={
          isFloating
            ? `notranslate w-8 h-8 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center bg-white/10 hover:bg-white/20 text-white border border-white/20 transition-all duration-200 cursor-pointer select-none relative group ${className}`
            : `notranslate inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-[13px] sm:text-xs font-semibold shadow-xs transition-all duration-200 cursor-pointer select-none max-w-full ${className}`
        }
        translate="no"
        aria-label="Change language"
        title="Change Website Language / भाषा बदलें"
        aria-expanded={isOpen}
      >
        <TranslateIcon className={isFloating ? "w-4 h-4 text-white" : "w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-800 shrink-0"} />
        {!isFloating && (
          <>
            <span className="notranslate truncate max-w-[65px] sm:max-w-none" translate="no">
              {activeLangObj.nativeName}
            </span>
            <ChevronDown
              className={`w-3 h-3 sm:w-3.5 sm:h-3.5 text-slate-500 transition-transform duration-200 shrink-0 ${
                isOpen ? "rotate-180" : ""
              }`}
            />
          </>
        )}
        {isFloating && (
          <span className="absolute -bottom-1 -end-1 text-[12px] font-black uppercase tracking-tighter bg-brand-orange text-white px-1 rounded-sm leading-none py-0.5 shadow-xs">
            {currentLang.toUpperCase()}
          </span>
        )}
      </button>

      {isOpen && typeof document !== "undefined" &&
        createPortal(
          <>
            {/* Mobile backdrop to dismiss cleanly when clicking outside */}
            <div
              className="fixed inset-0 z-[99998] bg-black/20 backdrop-blur-[0.5px] md:hidden"
              onClick={() => setIsOpen(false)}
            />
            <div
              ref={dropdownMenuRef}
              style={{
                position: "fixed",
                top: `${menuCoords.top}px`,
                left: `${menuCoords.left}px`,
                width: `${menuCoords.width}px`,
                maxHeight: `${menuCoords.maxHeight}px`,
                zIndex: 99999,
              }}
              className="notranslate bg-white border border-slate-200/90 rounded-xl shadow-2xl p-1.5 flex flex-col gap-0.5 text-slate-800 animate-in fade-in zoom-in-95 duration-150 overflow-y-auto ring-1 ring-black/5"
              translate="no"
            >
              <div
                className="px-2.5 py-1 text-[12px] font-bold tracking-wider text-slate-400 uppercase border-b border-slate-100 mb-0.5 notranslate select-none sticky top-0 bg-white z-10"
                translate="no"
              >
                Select Language
              </div>
              {languages.map((lang) => {
                const isSelected = currentLang === lang.code;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => selectLanguage(lang.code)}
                    className={`notranslate flex items-center justify-between w-full px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors text-start cursor-pointer ${
                      isSelected
                        ? "bg-orange-50 text-brand-orange font-bold"
                        : "hover:bg-slate-100 text-slate-700"
                    }`}
                    translate="no"
                  >
                    <span className="notranslate flex items-center gap-1.5" translate="no">
                      {isSelected && <Check className="w-3.5 h-3.5 text-brand-orange shrink-0" />}
                      <span className={isSelected ? "font-bold" : ""}>
                        {lang.nativeName} {lang.nativeName !== lang.name && `(${lang.name})`}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </>,
          document.body
        )
      }
    </div>
  );
}
