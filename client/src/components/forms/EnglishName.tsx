import { useEffect, useRef, useState } from "react";
import { spellName } from "@/lib/i18n/personName";
import { englishOf, fetchEnglish, isForeign, setEnglish } from "@/lib/i18n/toEnglish";

/**
 * Under a name typed in Hindi, Urdu or another script: its English spelling, which goes on the card, receipt and
 * certificate. The person can correct it. An organisation's name is translated, a person's only spelt.
 */
export function EnglishName({ value, organisation = false }: { value: string; organisation?: boolean }) {
  const name = value.trim();
  const foreign = isForeign(name) && name.length > 1;
  const [english, setSpelling] = useState("");
  const corrected = useRef(false);

  useEffect(() => {
    if (!foreign) return;
    let alive = true;
    corrected.current = false;
    // Something to read at once; Google's usual spelling follows.
    setSpelling(englishOf(name) || (organisation ? "" : spellName(name)));
    const timer = setTimeout(() => {
      fetchEnglish([name], organisation ? [] : [name]).then(() => alive && !corrected.current && setSpelling((now) => englishOf(name) || now));
    }, 700);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [foreign, name, organisation]);

  if (!foreign) return null;
  return (
    <div className="mt-2 block text-[13px] text-slate-600">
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
          corrected.current = true;
          setSpelling(next);
          setEnglish(name, next);
        }}
        className="mt-1 w-full h-9 px-3 rounded-lg border border-slate-300 bg-slate-50 text-sm text-[#071527] outline-none focus:border-brand-orange"
      />
    </div>
  );
}
