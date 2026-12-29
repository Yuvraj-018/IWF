import { useEffect, useState } from "react";
import { englishOf, fetchEnglish, isForeign, setEnglish } from "@/lib/i18n/toEnglish";

/**
 * Under a name typed in Hindi, Urdu or another script: its English spelling, which goes on the card, receipt and
 * certificate. The person can correct it.
 */
export function EnglishName({ value }: { value: string }) {
  const name = value.trim();
  const foreign = isForeign(name) && name.length > 1;
  const [english, setSpelling] = useState("");

  useEffect(() => {
    if (!foreign) return;
    let alive = true;
    setSpelling(englishOf(name) || "");
    const timer = setTimeout(() => {
      fetchEnglish([name]).then(() => alive && setSpelling((now) => now || englishOf(name) || ""));
    }, 700);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [foreign, name]);

  if (!foreign) return null;
  return (
    <div className="mt-2 block text-[11px] text-slate-600">
      <span>Name in English letters, as it will be printed. Correct it if needed.</span>
      <input
        type="text"
        aria-label="Name in English letters"
        dir="ltr"
        value={english}
        maxLength={120}
        autoComplete="off"
        onChange={(e) => {
          const next = e.target.value.replace(/[^\p{Script=Latin}\p{M}\s.'’&,()-]/gu, "");
          setSpelling(next);
          setEnglish(name, next);
        }}
        className="mt-1 w-full h-9 px-3 rounded-lg border border-slate-300 bg-slate-50 text-sm text-[#071527] outline-none focus:border-brand-orange"
      />
    </div>
  );
}
