/**
 * A person's name in English letters. Many names are also ordinary words (امتیاز "distinction", प्रकाश "light"), so
 * Google is asked for the name inside a sentence, and its answer is only used when it sounds like the name.
 * Otherwise the letters themselves are written in English; the person can correct the spelling under the name.
 */
const SENTENCES: Record<string, string> = {
  hi: "मेरा नाम {} है।",
  mr: "माझे नाव {} आहे.",
  ne: "मेरो नाम {} हो।",
  ur: "میرا نام {} ہے۔",
  ar: "اسمي {}.",
  fa: "نام من {} است.",
  bn: "আমার নাম {}।",
  as: "মোৰ নাম {}।",
  ta: "என் பெயர் {}.",
  te: "నా పేరు {}.",
  kn: "ನನ್ನ ಹೆಸರು {}.",
  ml: "എന്റെ പേര് {}.",
  pa: "ਮੇਰਾ ਨਾਮ {} ਹੈ।",
  gu: "મારું નામ {} છે.",
  or: "ମୋର ନାମ {}।",
};
export const nameSentence = (name: string, lang: string): string => (SENTENCES[lang] || "{}").replace("{}", name);

// The Indian scripts share one layout: the same sound sits at the same place in each script's block.
const BLOCKS: [number, string][] = [[0x900, "hi"], [0x980, "bn"], [0xa00, "pa"], [0xa80, "gu"], [0xb00, "or"], [0xb80, "ta"], [0xc00, "te"], [0xc80, "kn"], [0xd00, "ml"]];
const VOWELS: Record<number, string> = { 5: "a", 6: "a", 7: "i", 8: "i", 9: "u", 10: "u", 11: "ri", 14: "e", 15: "e", 16: "ai", 17: "o", 18: "o", 19: "o", 20: "au", 13: "e" };
const SIGNS: Record<number, string> = { 0x3e: "a", 0x3f: "i", 0x40: "i", 0x41: "u", 0x42: "u", 0x43: "ri", 0x45: "e", 0x46: "e", 0x47: "e", 0x48: "ai", 0x49: "o", 0x4a: "o", 0x4b: "o", 0x4c: "au" };
const CONSONANTS = "k kh g gh n ch chh j jh n t th d dh n t th d dh n n p ph b bh m y r r l l l v sh sh s h".split(" ");
const DOTTED: Record<number, string> = { 0x58: "q", 0x59: "kh", 0x5a: "gh", 0x5b: "z", 0x5c: "r", 0x5d: "rh", 0x5e: "f", 0x5f: "y" };
const WITH_NUKTA: Record<string, string> = { k: "q", kh: "kh", g: "gh", j: "z", d: "r", dh: "rh", ph: "f", y: "y" };
/** Scripts whose silent final "a" is not written in English: राम is Ram, రామ is Rama. */
const DROP_FINAL_A = new Set(["hi", "bn", "pa", "gu"]);

function indianWord(word: string): string {
  const sounds: { c: string; v: string; silent?: boolean }[] = [];
  let script = "";
  const chars = [...word.normalize("NFC")];
  chars.forEach((char, i) => {
    const code = char.codePointAt(0)!;
    const block = BLOCKS.find(([start]) => code >= start && code < start + 0x80);
    if (!block) {
      if (/[\p{Script=Latin}.'-]/u.test(char)) sounds.push({ c: char, v: "", silent: true });
      return;
    }
    script = block[1];
    const at = code - block[0];
    const last = sounds[sounds.length - 1];
    if (script === "bn" && code === 0x9ce) sounds.push({ c: "t", v: "", silent: true });
    else if (script === "ml" && at >= 0x7a) sounds.push({ c: ["n", "n", "r", "l", "l", "k"][at - 0x7a], v: "", silent: true });
    else if (VOWELS[at]) sounds.push({ c: "", v: VOWELS[at], silent: true });
    else if (at >= 0x15 && at <= 0x39) {
      const c = script === "bn" && at === 0x2f ? "y" : CONSONANTS[at - 0x15];
      sounds.push({ c: c ?? "", v: "a" });
    } else if (DOTTED[at]) sounds.push({ c: DOTTED[at], v: "a" });
    else if (at === 0x3c && last) last.c = WITH_NUKTA[last.c] || last.c;
    else if (SIGNS[at] && last) Object.assign(last, { v: SIGNS[at], silent: true });
    else if (at === 0x4d && last) Object.assign(last, { v: "", silent: true });
    else if (at === 1 || at === 2 || (script === "pa" && at === 0x70)) {
      const next = chars[i + 1] ? CONSONANTS[(chars[i + 1].codePointAt(0)! - block[0]) - 0x15] || "" : "";
      sounds.push({ c: /^[pbm]/.test(next) ? "m" : "n", v: "", silent: true });
    }
  });
  if (DROP_FINAL_A.has(script)) {
    const inherent = (s?: { v: string; silent?: boolean }) => Boolean(s && s.v === "a" && !s.silent);
    if (sounds.length > 1 && inherent(sounds[sounds.length - 1])) sounds[sounds.length - 1].v = "";
    // The same in the middle: इमरान is Imran.
    for (let i = sounds.length - 2; i > 0; i--) {
      if (script !== "bn" && inherent(sounds[i]) && sounds[i - 1].v && sounds[i + 1].c && sounds[i + 1].v) sounds[i].v = "";
    }
  }
  return sounds.map((s) => s.c + s.v).join("");
}

const ARABIC: Record<string, string> = {
  "ا": "a", "آ": "a", "أ": "a", "إ": "i", "ٱ": "a", "ب": "b", "پ": "p", "ت": "t", "ٹ": "t", "ة": "a", "ث": "s", "ج": "j", "چ": "ch", "ح": "h", "خ": "kh",
  "د": "d", "ڈ": "d", "ذ": "z", "ر": "r", "ڑ": "r", "ز": "z", "ژ": "zh", "س": "s", "ش": "sh", "ص": "s", "ض": "z", "ط": "t", "ظ": "z", "ع": "a", "غ": "gh",
  "ف": "f", "ق": "q", "ک": "k", "ك": "k", "گ": "g", "ل": "l", "م": "m", "ن": "n", "ں": "n", "و": "w", "ؤ": "u", "ہ": "h", "ه": "h", "ھ": "h", "ۃ": "a",
  "ی": "y", "ي": "y", "ى": "a", "ئ": "i", "ے": "e", "ء": "",
};
const MARKS: Record<string, string> = { "\u064e": "a", "\u0650": "i", "\u064f": "u" };
/** Arabic letters leave out the short vowels, so they are guessed; the commonest names are known. */
const KNOWN: Record<string, string> = { "محمد": "Mohammad", "احمد": "Ahmad", "أحمد": "Ahmad", "علی": "Ali", "علي": "Ali", "حسین": "Hussain", "حسين": "Hussain", "حسن": "Hasan", "عبد": "Abdul", "خان": "Khan", "فاطمہ": "Fatima", "فاطمة": "Fatima", "الرحمن": "Rahman", "الرحمان": "Rahman", "الدین": "Uddin", "الدين": "Uddin" };

function arabicWord(word: string): string {
  if (KNOWN[word]) return KNOWN[word];
  const parts: string[] = [];
  const chars = [...word];
  chars.forEach((char, i) => {
    if (char === "\u0651" && parts.length) return void parts.push(parts[parts.length - 1]);
    let out = MARKS[char] ?? ARABIC[char] ?? (/[\p{Script=Latin}.'-]/u.test(char) ? char : "");
    const before = parts[parts.length - 1] || "";
    const after = ARABIC[chars[i + 1]] || "";
    // Between consonants "و" and "ی" are the vowels u and i, and before "ا" the "ی" is iy.
    if (out === "w" && before && !/^[aiu]/.test(before) && !/^[aiu]/.test(after)) out = "u";
    if (out === "y" && before && !/^[aiu]/.test(before)) out = /^[aiu]/.test(after) ? "iy" : "i";
    if (out) parts.push(out);
  });
  // Consonants in a row: Wasim, Akram, Ansari.
  const vowel = (part?: string) => Boolean(part && /^[aiue]/.test(part));
  const first = parts.findIndex(vowel);
  const last = parts.length - 1;
  const joined = parts
    .map((part, i) => {
      if (vowel(part) || vowel(parts[i + 1]) || i === last) return part;
      return i === 0 || i === last - 1 ? `${part}a` : part;
    })
    .join("");
  // Imtiyaz, Iqbal, Irfan: "a" before two consonants and a long "a".
  return parts[last - 1] === "a" ? joined.replace(/^a(?=(?:[^aiue]{2,4})(?:iy)?a[^aiue]+$)/, "i") : joined;
}

/** The name written letter by letter in English. */
export function spellName(name: string): string {
  return name
    .split(/\s+/)
    .map((word) => (/\p{Script=Arabic}/u.test(word) ? arabicWord(word) : indianWord(word)))
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");
}

/** What is left of a word when the spelling differences of one name are taken away: Waseem and Vasim are both "sm". */
const sound = (word: string) =>
  word
    .toLowerCase()
    .replace(/ph/g, "f")
    .replace(/ngh/g, "n")
    .replace(/sh|ch|th|[kg]h/g, (m) => ({ sh: "s", ch: "c", th: "t", kh: "k", gh: "g" })[m]!)
    .replace(/q/g, "k").replace(/x/g, "ks").replace(/[jz]/g, "z").replace(/c(?=[aou lr]|$)/g, "k").replace(/b/g, "b")
    .replace(/[^bcdfgklmnprstz]/g, "")
    .replace(/(.)\1+/g, "$1");

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
const alike = (a: string, b: string) => {
  const [x, y] = [sound(a), sound(b)];
  return distance(x, y) <= Math.floor(Math.max(x.length, y.length) / 3);
};

/** Google's answer for the sentence, as a name: the words that sound like the original, the others spelt out. */
export function nameFrom(name: string, answer: string): string {
  const spelt = spellName(name);
  const got = (/\bname(?:\s+is|\s*:|['’]s)?\s+(.+)$/i.exec(answer)?.[1] || answer).replace(/[.।۔"“”]+$/g, "").trim();
  if (!got || !spelt) return spelt;
  const [mine, theirs] = [spelt.split(" "), got.split(/\s+/)];
  if (mine.length !== theirs.length) return alike(spelt, got) ? got : spelt;
  return mine.map((word, i) => (alike(word, theirs[i]) ? theirs[i][0].toUpperCase() + theirs[i].slice(1) : word)).join(" ");
}
