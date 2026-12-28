import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { Eye, List, Loader2, RotateCcw, Save, Search, Upload, X } from "lucide-react";
import { api } from "../../services/api";
import { getClientUrl } from "../../services/config";
import { uploadPublicFile } from "../../services/uploadPublicFile";

/**
 * Edits any text or built-in photo of a website page. The page itself, open in a frame, reports what it
 * shows section by section (client/src/lib/pageContent), so new sections and pages need no work here.
 * Changes are kept per page in the setting "page_text_<page>"; header and footer in "page_text_site".
 */
interface Item {
  kind: "text" | "image";
  scope: string;
  key: string;
  section: string;
  src?: string;
}
type Content = Record<string, { text?: Record<string, string>; images?: Record<string, string> }>;

const idOf = (i: Pick<Item, "kind" | "scope" | "key">) => `${i.scope}|${i.kind}|${i.key}`;
const SITE = "site";
/**
 * Saved as [original, new] pairs: a sentence or file name contains full stops, and the server drops
 * object keys that do. Older records kept an object.
 */
const pairs = (box: unknown): Array<[string, string]> =>
  Array.isArray(box) ? (box as Array<[string, string]>) : (Object.entries(box || {}) as Array<[string, string]>);
/** Same rule as pageScope in the client. */
const pageScope = (route: string) =>
  route.toLowerCase().replace(/^\/patients\/.+/, "/patients").replace(/^\/+|\/+$/g, "").replace(/[^a-z0-9]+/g, "_").slice(0, 48) || "home";

export default function PageContentEditor({
  title,
  route,
  settings,
  canUpload,
  onClose,
  onSaved,
}: {
  title: string;
  route: string;
  settings: Record<string, any>;
  canUpload: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const siteUrl = getClientUrl();
  const origin = siteUrl ? new URL(siteUrl).origin : "";
  const scope = pageScope(route);
  const frame = useRef<HTMLIFrameElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const uploadFor = useRef<Item | null>(null);

  const [items, setItems] = useState<Item[]>([]);
  const [noAnswer, setNoAnswer] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [active, setActive] = useState("");
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState("");
  const [view, setView] = useState<"list" | "page">("list");

  const saved = useMemo(() => {
    const out: Record<string, string> = {};
    for (const s of [scope, SITE]) {
      const c = settings[`page_text_${s}`] || {};
      for (const [k, v] of pairs(c.text)) out[`${s}|text|${k}`] = String(v);
      for (const [k, v] of pairs(c.images)) out[`${s}|image|${k}`] = String(v);
    }
    return out;
  }, [settings, scope]);

  /** What the website will show for an item; empty means the original. */
  const valueOf = (id: string) => values[id] ?? saved[id] ?? "";
  const changed = Object.keys(values).filter((id) => values[id] !== (saved[id] ?? ""));

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== origin || e.source !== frame.current?.contentWindow || e.data?.source !== "islah-site") return;
      if (e.data.type === "content" && Array.isArray(e.data.items)) {
        setNoAnswer(false);
        // Parts behind a tab or step appear when opened in the preview: add them, keep the rest.
        setItems((prev) => {
          const known = new Map(prev.map((i) => [idOf(i), i]));
          const fresh = (e.data.items as Item[]).filter((i) => i.scope === scope || i.scope === SITE);
          fresh.forEach((i) => known.set(idOf(i), i));
          const now = new Set(fresh.map(idOf));
          return [...fresh, ...prev.filter((i) => !now.has(idOf(i)))];
        });
      }
      if (e.data.type === "pick") {
        const id = idOf(e.data);
        setSearch("");
        setActive(id);
        setView("list");
        setTimeout(() => {
          const el = listRef.current?.querySelector<HTMLElement>(`[data-item="${CSS.escape(id)}"]`);
          el?.scrollIntoView({ block: "center" });
          el?.querySelector<HTMLElement>("textarea,button")?.focus({ preventScroll: true });
        }, 60);
      }
    };
    window.addEventListener("message", onMessage);
    const t = setTimeout(() => setNoAnswer(true), 15000);
    return () => {
      window.removeEventListener("message", onMessage);
      clearTimeout(t);
    };
  }, [origin, scope]);

  const contentFrom = (vals: Record<string, string>): Content => {
    const out: Content = { [scope]: { text: {}, images: {} }, [SITE]: { text: {}, images: {} } };
    for (const [id, v] of Object.entries(vals)) {
      const [s, kind, ...rest] = id.split("|");
      const key = rest.join("|");
      if (!v.trim() || v.trim() === key || !out[s]) continue;
      out[s][kind === "image" ? "images" : "text"]![key] = v.trim();
    }
    return out;
  };

  // Unsaved changes are shown in the page straight away.
  useEffect(() => {
    if (!items.length) return;
    frame.current?.contentWindow?.postMessage(
      { source: "islah-cms", type: "preview", content: contentFrom({ ...saved, ...values }) },
      origin
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [values, saved, items.length]);

  const focusOnPage = (i: Item) => {
    setActive(idOf(i));
    frame.current?.contentWindow?.postMessage(
      { source: "islah-cms", type: "focus", kind: i.kind, scope: i.scope, key: i.key },
      origin
    );
  };

  const upload = async (file: File) => {
    const item = uploadFor.current;
    if (!item) return;
    const id = idOf(item);
    setUploading(id);
    try {
      const url = await uploadPublicFile(file, `page-${item.scope}-${item.key}`.replace(/[^a-zA-Z0-9-]+/g, "-").toLowerCase(), `${title}: ${item.key}`);
      setValues((v) => ({ ...v, [id]: url }));
    } catch (e: any) {
      toast.error(e?.message || "Upload failed");
    } finally {
      setUploading("");
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      const fresh = await api.getSettings({ force: true });
      if (!fresh?.success) throw new Error("Could not load the current page. Nothing was saved.");
      for (const s of new Set(changed.map((id) => id.split("|")[0]))) {
        const current = fresh.data?.[`page_text_${s}`] || {};
        const text: Record<string, string> = Object.fromEntries(pairs(current.text));
        const images: Record<string, string> = Object.fromEntries(pairs(current.images));
        for (const id of changed) {
          const [itemScope, kind, ...rest] = id.split("|");
          if (itemScope !== s) continue;
          const key = rest.join("|");
          const box = kind === "image" ? images : text;
          const v = values[id].trim();
          if (v && v !== key) box[key] = v;
          else delete box[key];
        }
        const res = await api.updateSetting(`page_text_${s}`, {
          text: Object.entries(text),
          images: Object.entries(images),
        });
        if (!res?.success) throw new Error(res?.message || "Could not save");
      }
      toast.success("Saved. The website shows it within a minute.");
      setValues({});
      onSaved();
    } catch (e: any) {
      toast.error(e?.message || "Could not save");
    } finally {
      setSaving(false);
    }
  };

  const close = () => {
    if (changed.length && !window.confirm("You have changes that are not saved. Close anyway?")) return;
    onClose();
  };

  const q = search.trim().toLowerCase();
  const groups = useMemo(() => {
    const map = new Map<string, Item[]>();
    for (const i of items) {
      if (q && !`${i.key} ${valueOf(idOf(i))} ${i.section}`.toLowerCase().includes(q)) continue;
      const name = i.scope === SITE ? `${i.section} (every page)` : i.section;
      map.set(name, [...(map.get(name) || []), i]);
    }
    // The page's own sections first, then the parts shared by every page.
    return [...map].sort((a, b) => Number(a[1][0].scope === SITE) - Number(b[1][0].scope === SITE));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, q, values, saved]);

  return createPortal(
    <div className="fixed inset-0 z-[60] bg-slate-100 flex flex-col">
      <div className="bg-white border-b border-slate-200 px-3 sm:px-4 py-2.5 flex items-center gap-2">
        <button type="button" onClick={close} aria-label="Close" className="p-2 rounded-lg hover:bg-slate-100 text-slate-600">
          <X className="w-4 h-4" />
        </button>
        <p className="text-sm font-bold text-slate-900 truncate flex-1 min-w-0">{title}</p>
        <button
          type="button"
          onClick={() => setView(view === "list" ? "page" : "list")}
          className="lg:hidden inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-bold text-slate-700"
        >
          {view === "list" ? <Eye className="w-3.5 h-3.5" /> : <List className="w-3.5 h-3.5" />}
          {view === "list" ? "See page" : "Edit"}
        </button>
        <button
          type="button"
          onClick={save}
          disabled={saving || !changed.length}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#f97316] hover:bg-[#ea580c] disabled:opacity-40 text-white text-xs font-bold"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />} Save
          {changed.length ? ` (${changed.length})` : ""}
        </button>
      </div>

      <div className="flex-1 min-h-0 flex">
        <div className={`${view === "list" ? "flex" : "hidden"} lg:flex flex-col w-full lg:w-[420px] bg-white border-r border-slate-200 min-h-0`}>
          <div className="p-3 border-b border-slate-100 space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Find a text on this page"
                className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-200 text-xs outline-none focus:border-[#f97316]"
              />
            </div>
            <p className="text-[11px] text-slate-500">
              Click a text or photo on the page, or pick it here. To reach text inside a tab, open the tab on the page first.
            </p>
          </div>
          <div ref={listRef} className="flex-1 overflow-y-auto p-3 space-y-5">
            {!siteUrl && <p className="text-xs text-rose-600">The website address is not set for this CMS (VITE_CLIENT_URL).</p>}
            {siteUrl && !items.length && (
              <p className="text-xs text-slate-500 flex items-center gap-2">
                {noAnswer ? (
                  "The website page did not open here. Check that the latest version of the website is live, then try again."
                ) : (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Opening the page…
                  </>
                )}
              </p>
            )}
            {groups.map(([name, list]) => (
              <section key={name} className="space-y-2">
                <h3 className="text-xs font-bold text-slate-900 sticky -top-3 bg-white py-1.5">{name}</h3>
                {list.map((i) => {
                  const id = idOf(i);
                  const value = valueOf(id);
                  return (
                    <div
                      key={id}
                      data-item={id}
                      className={`rounded-lg border p-2 ${active === id ? "border-[#f97316] bg-orange-50/40" : "border-slate-200"}`}
                    >
                      {i.kind === "text" ? (
                        <textarea
                          rows={Math.min(6, Math.max(1, Math.ceil((value || i.key).length / 52)))}
                          value={value || (values[id] === "" ? "" : i.key)}
                          onFocus={() => focusOnPage(i)}
                          onChange={(e) => setValues((v) => ({ ...v, [id]: e.target.value }))}
                          aria-label={i.key}
                          className="w-full text-xs text-slate-900 bg-transparent outline-none resize-y"
                        />
                      ) : (
                        <div className="flex items-center gap-3">
                          <img src={value || i.src} alt="" className="w-20 h-14 object-cover rounded bg-slate-100 shrink-0" />
                          <button
                            type="button"
                            disabled={!canUpload || Boolean(uploading)}
                            onFocus={() => focusOnPage(i)}
                            onClick={() => {
                              uploadFor.current = i;
                              fileRef.current?.click();
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-[11px] font-bold"
                          >
                            {uploading === id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />} Change photo
                          </button>
                        </div>
                      )}
                      {value && value !== i.key && (
                        <button
                          type="button"
                          onClick={() => setValues((v) => ({ ...v, [id]: "" }))}
                          className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-rose-600"
                        >
                          <RotateCcw className="w-3 h-3" /> Back to original
                        </button>
                      )}
                    </div>
                  );
                })}
              </section>
            ))}
            {items.length > 0 && !groups.length && <p className="text-xs text-slate-500">Nothing on this page matches.</p>}
          </div>
        </div>
        <div className={`${view === "page" ? "block" : "hidden"} lg:block flex-1 min-w-0`}>
          {siteUrl && <iframe ref={frame} title={`${title} on the website`} src={`${siteUrl}${route}?cms-edit=1`} className="w-full h-full bg-white" />}
        </div>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) upload(f);
        }}
      />
    </div>,
    document.body
  );
}
