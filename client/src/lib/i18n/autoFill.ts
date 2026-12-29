/**
 * Google Translate for text that has no translation of its own yet. It runs in a hidden frame
 * (public/translate-frame.html) on copies of the text, so it never touches the page, the forms or what a
 * visitor has typed. Results are kept in the browser tab, so the next page does not ask for the menu again.
 */
type Slots = string[];

const KEEP_WAITING_MS = 20000;
const BATCH = 60;
const SEP = "\u0001";

let code = "";
let frame: HTMLIFrameElement | null = null;
let frameReady = false;
let onResult: () => void = () => {};
let timer: ReturnType<typeof setTimeout> | undefined;
let nextId = 1;
let queue = new Map<string, Slots>();
let sent = new Map<number, { keys: string[]; at: number }>();
/** null: asked and not translated; not asked again. */
let done = new Map<string, Slots | null>();

export function startAutoFill(language: string | null, whenDone: () => void) {
  if (language === code) return;
  code = language || "";
  onResult = whenDone;
  frame?.remove();
  frame = null;
  frameReady = false;
  queue = new Map();
  sent = new Map();
  done = new Map(readKept());
}

const KEPT = "islah_translated_";
const KEPT_MOST = 1_500_000;

function readKept(): [string, Slots][] {
  try {
    return code ? JSON.parse(sessionStorage.getItem(KEPT + code) || "[]") : [];
  } catch {
    return [];
  }
}

function keep() {
  try {
    const text = JSON.stringify([...done].filter(([, slots]) => slots));
    if (text.length < KEPT_MOST) sessionStorage.setItem(KEPT + code, text);
  } catch {
    // No room or not allowed: asked again on the next page.
  }
}

function openFrame() {
  frame = document.createElement("iframe");
  frame.src = `/translate-frame.html?l=${code}`;
  frame.title = "";
  frame.tabIndex = -1;
  frame.setAttribute("aria-hidden", "true");
  frame.setAttribute("data-no-edit", "");
  frame.style.cssText = "position:fixed;left:0;bottom:0;width:600px;height:300px;border:0;opacity:0;pointer-events:none;z-index:-1";
  document.body.appendChild(frame);
}

function flush() {
  timer = undefined;
  if (!queue.size || !code) return;
  if (!frame) return openFrame();
  if (!frameReady) return;
  const batch = [...queue].slice(0, BATCH);
  batch.forEach(([key]) => queue.delete(key));
  const id = nextId++;
  sent.set(id, { keys: batch.map(([key]) => key), at: Date.now() });
  frame.contentWindow?.postMessage({ type: "islah-translate", id, items: batch.map(([, slots]) => slots) }, window.location.origin);
  // No answer (no connection, or Google blocked): the text stays in English.
  setTimeout(() => {
    const lost = sent.get(id);
    if (!lost) return;
    sent.delete(id);
    lost.keys.forEach((key) => done.set(key, null));
  }, KEEP_WAITING_MS);
  if (queue.size) timer = setTimeout(flush, 50);
}

/**
 * Puts the translated words back into the page's own pieces ("Read our ", a link, " first."). A link keeps its
 * words; what comes before and after it may move, as the word order differs between languages.
 */
function slotsFrom(p: Element, asked: Slots): Slots | null {
  const pieces: { i: number; text: string }[] = [];
  const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const i = Number((walker.currentNode.parentElement?.closest("[data-i]") as HTMLElement | null)?.dataset.i ?? -1);
    const last = pieces[pieces.length - 1];
    if (last && (last.i === i || i < 0)) last.text += (walker.currentNode as Text).data;
    else pieces.push({ i, text: (walker.currentNode as Text).data });
  }
  if (asked.length === 1) return [pieces.map((x) => x.text).join("").trim()];
  // Even places are plain text, odd ones are inside a link or bold text (see textSlots in pageContent.ts).
  const out: Slots = asked.map(() => "");
  let place = 0;
  for (const { i, text } of pieces) {
    if (i % 2 === 1) {
      if (i < place) return null;
      place = i;
      out[i] += text;
    } else {
      if (place % 2 === 1) place += 1;
      if (place >= out.length) return null;
      out[place] += text;
    }
  }
  return asked.every((a, i) => i % 2 === 0 || !a.trim() || out[i].trim()) ? out : null;
}

/** A translation Google already gave for the website's own text; asks for nothing. */
export const alreadyFilled = (text: string): string | null => done.get(text)?.[0] || null;

if (typeof window !== "undefined") {
  window.addEventListener("message", (e) => {
    if (!frame || e.source !== frame.contentWindow || e.origin !== window.location.origin || e.data?.code !== code) return;
    if (e.data.type === "islah-translate-ready") {
      frameReady = true;
      flush();
    }
    if (e.data.type === "islah-translated") {
      const id = Number(e.data.id);
      const batch = sent.get(id);
      if (!batch) return;
      sent.delete(id);
      // Parsed as an inert document: only its text is read.
      const parts = new DOMParser().parseFromString(e.data.html, "text/html").querySelectorAll("p");
      batch.keys.forEach((key, n) => {
        const asked = key.split(SEP);
        done.set(key, parts[n] ? slotsFrom(parts[n], asked) : null);
      });
      keep();
      onResult();
    }
  });
}

/** Results for the pieces of one sentence; undefined while waiting, null when there is none. */
export function autoFill(slots: Slots): Slots | null | undefined {
  if (!code) return null;
  const key = slots.join(SEP);
  const result = done.get(key);
  if (result !== undefined) return result;
  if (![...sent.values()].some((s) => s.keys.includes(key))) {
    queue.set(key, slots);
    timer ??= setTimeout(flush, 60);
  }
  return undefined;
}
