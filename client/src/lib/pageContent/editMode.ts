import { getContent, imageKey, originalHint, originalImage, originalText, setContent, tidy } from "./pageContent";

/**
 * Runs only when a page is open inside the CMS page editor (?cms-edit=1 in a frame).
 * Sends the page's own texts and photos to the CMS, section by section, and shows unsaved changes.
 */
export interface EditableItem {
  kind: "text" | "image";
  scope: string;
  key: string;
  section: string;
  /** Picture as shown now (images only). */
  src?: string;
}

/** The heading's own wording, so an unsaved edit does not rename its section in the CMS. */
function headingText(h: Element): string {
  const w = document.createTreeWalker(h, NodeFilter.SHOW_TEXT);
  let out = "";
  while (w.nextNode()) out += originalText(w.currentNode as Text)?.original ?? "";
  return tidy(out).slice(0, 90);
}

const isShown = (el: Element) => (el as HTMLElement).getClientRects().length > 0;

function sectionName(el: Element): string {
  if (el.closest("[data-site-part]")) return el.closest("footer") ? "Footer" : "Header and menu";
  let box: Element | null = el;
  while (box && box.tagName !== "MAIN") {
    // The first heading of the nearest block that has one names the section.
    if (box.tagName === "SECTION" || box.parentElement?.tagName === "MAIN") {
      const h = box.querySelector("h1,h2,h3");
      const name = h && headingText(h);
      if (name) return name;
    }
    box = box.parentElement;
  }
  return "Page";
}

/** Every text saved elsewhere in the CMS (phone, address, office names...): edited there, not here. */
function savedStrings(settings: Record<string, any>): Set<string> {
  const out = new Set<string>();
  const visit = (v: unknown) => {
    if (typeof v === "string") out.add(tidy(v));
    else if (v && typeof v === "object") Object.values(v).forEach(visit);
  };
  for (const [k, v] of Object.entries(settings)) if (!k.startsWith("page_text_")) visit(v);
  return out;
}

export async function startEditMode(settings: Record<string, any>) {
  const siteText = new Set((await import("virtual:site-text")).default);
  const elsewhere = savedStrings(settings);
  const cms = window.parent;
  const style = document.createElement("style");
  style.textContent = `.cms-focus{outline:3px solid #f97316!important;outline-offset:3px}`;
  document.head.append(style);

  const editable = (t: string) => t.length > 1 && siteText.has(t) && !elsewhere.has(t);
  const textItem = (n: Text): EditableItem | null => {
    // Lists of states or countries would only bury the page's own wording.
    if ((n.parentElement?.closest("select")?.options.length ?? 0) > 15) return null;
    const found = originalText(n);
    const key = found && tidy(found.original);
    if (!found || !key || !editable(key)) return null;
    return { kind: "text", scope: found.scope, key, section: sectionName(n.parentElement!) };
  };
  const hintItem = (el: Element): EditableItem | null => {
    const found = originalHint(el);
    const key = found && tidy(found.original);
    return found && key && editable(key) ? { kind: "text", scope: found.scope, key, section: sectionName(el) } : null;
  };
  const imageItem = (img: HTMLImageElement): EditableItem | null => {
    const found = originalImage(img);
    const key = found && imageKey(found.original);
    return found && key ? { kind: "image", scope: found.scope, key, section: sectionName(img), src: img.src } : null;
  };
  const eachText = (visit: (n: Text) => boolean | void) => {
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) if (visit(w.currentNode as Text)) return;
  };

  let last = "";
  const send = () => {
    const items: EditableItem[] = [];
    const done = new Set<string>();
    const push = (i: EditableItem | null) => {
      if (!i) return;
      const id = `${i.scope}|${i.kind}|${i.key}`;
      if (!done.has(id)) {
        done.add(id);
        items.push(i);
      }
    };
    // Document order, so the list in the CMS follows the page from top to bottom.
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    while (w.nextNode()) {
      const n = w.currentNode;
      if (n instanceof Text) push(textItem(n));
      else if (n instanceof HTMLImageElement) push(imageItem(n));
      else if (n instanceof Element && n.hasAttribute("placeholder")) push(hintItem(n));
    }
    const body = JSON.stringify(items);
    if (body === last) return;
    last = body;
    cms.postMessage({ source: "islah-site", type: "content", path: window.location.pathname, items }, "*");
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  const sendSoon = () => {
    clearTimeout(timer);
    timer = setTimeout(send, 400);
  };
  new MutationObserver(sendSoon).observe(document.body, { subtree: true, childList: true, characterData: true });
  sendSoon();

  window.addEventListener("message", (e) => {
    if (e.source !== cms || e.data?.source !== "islah-cms") return;
    if (e.data.type === "preview" && e.data.content && typeof e.data.content === "object") {
      setContent({ ...getContent(), ...e.data.content });
    }
    if (e.data.type === "focus") {
      let target: Element | null = null;
      const same = (i: EditableItem | null) => i && i.key === e.data.key && i.scope === e.data.scope;
      if (e.data.kind === "image") target = [...document.images].find((img) => same(imageItem(img)) && isShown(img)) || null;
      else
        eachText((n) => {
          if (!same(textItem(n)) || !isShown(n.parentElement!)) return;
          target = n.parentElement;
          return true;
        });
      if (!target && e.data.kind === "text") target = [...document.querySelectorAll("[placeholder]")].find((el) => same(hintItem(el)) && isShown(el)) || null;
      document.querySelectorAll(".cms-focus").forEach((el) => el.classList.remove("cms-focus"));
      if (target) {
        (target as Element).classList.add("cms-focus");
        (target as Element).scrollIntoView({ block: "center" });
      }
    }
  });

  // A click on the page opens that text or photo in the CMS. Tabs and accordions still work; links do not leave.
  document.addEventListener(
    "click",
    (e) => {
      const el = e.target as Element;
      if (el.closest("a")) e.preventDefault();
      if (el.closest("a")) e.stopPropagation();
      let item: EditableItem | null = el instanceof HTMLImageElement ? imageItem(el) : hintItem(el);
      if (!item) {
        const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        while (!item && w.nextNode()) item = textItem(w.currentNode as Text);
      }
      if (item) cms.postMessage({ source: "islah-site", type: "pick", kind: item.kind, scope: item.scope, key: item.key }, "*");
    },
    true,
  );
  document.addEventListener("submit", (e) => (e.preventDefault(), e.stopPropagation()), true);
}
