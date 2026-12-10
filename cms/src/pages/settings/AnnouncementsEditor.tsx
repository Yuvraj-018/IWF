import { useEffect, useState } from "react";
import { Plus, Trash2, Save, Loader2, Megaphone, ArrowUp, ArrowDown } from "lucide-react";

export interface Announcement {
  text: string;
  link: string;
  startsAt: string;
  endsAt: string;
  active: boolean;
  priority: number;
}

const blank = (): Announcement => ({ text: "", link: "", startsAt: "", endsAt: "", active: true, priority: 0 });

/**
 * The messages the website shows while no announcements have been saved.
 * Keep in sync with DEFAULT_TICKER_ITEMS in client/src/components/layout/SiteLayout.tsx.
 */
export const DEFAULT_ANNOUNCEMENTS: Pick<Announcement, "text" | "link">[] = [
  { text: "Notification for change in Registration", link: "/about/legal-status" },
  { text: "ISLAH — Integrated Social, Livelihood, Advancement & Humanitarian Action", link: "/" },
  { text: "Registered Office: Bathiya, Darbhanga, Bihar – 847423", link: "/about/legal-status" },
  { text: "Delhi Administrative Office: B-144, Abul Fazal Enclave-II, Okhla, New Delhi - 110025, India", link: "/contact" },
  { text: "Join our mission — volunteer, donate or partner with us", link: "/volunteer" },
  { text: "Free Health Camp — Medical Relief & Consultations | June 25", link: "/news-and-events" },
  { text: "Annual Scholarship Distribution — Education Support | July 15", link: "/news-and-events" },
];

/** ISO timestamp → value for a datetime-local input, in the browser's own timezone. */
function toLocalInput(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

const input =
  "w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-900 text-xs outline-none focus:border-[#f97316]";

function liveState(a: Announcement): { label: string; tone: string } {
  const now = Date.now();
  if (!a.active) return { label: "Off", tone: "bg-slate-100 text-slate-500 border-slate-200" };
  if (a.startsAt && new Date(a.startsAt).getTime() > now) return { label: "Scheduled", tone: "bg-blue-50 text-blue-700 border-blue-200" };
  if (a.endsAt && new Date(a.endsAt).getTime() < now) return { label: "Expired", tone: "bg-amber-50 text-amber-700 border-amber-200" };
  return { label: "Live", tone: "bg-emerald-50 text-emerald-700 border-emerald-200" };
}

/**
 * Edits the `announcements` site setting shown in the public website's top ticker.
 * Stored as one SiteSetting document, so the website reads it with the existing cached
 * /settings call: no extra database query per visitor.
 */
export default function AnnouncementsEditor({
  initial,
  saving,
  onSave,
}: {
  initial: Partial<Announcement>[];
  saving: boolean;
  onSave: (items: Announcement[]) => void;
}) {
  const [items, setItems] = useState<Announcement[]>([]);
  // True while the list shows the website's built-in messages that have never been saved here.
  const [usingDefaults, setUsingDefaults] = useState(false);

  useEffect(() => {
    const saved = initial || [];
    if (!saved.length) {
      setItems(DEFAULT_ANNOUNCEMENTS.map((d) => ({ ...blank(), ...d })));
      setUsingDefaults(true);
      return;
    }
    setUsingDefaults(false);
    setItems(saved.map((a) => ({ ...blank(), ...a, startsAt: toLocalInput(a.startsAt), endsAt: toLocalInput(a.endsAt) })));
  }, [initial]);

  const update = (i: number, patch: Partial<Announcement>) =>
    setItems((list) => list.map((a, idx) => (idx === i ? { ...a, ...patch } : a)));

  const move = (i: number, dir: -1 | 1) =>
    setItems((list) => {
      const j = i + dir;
      if (j < 0 || j >= list.length) return list;
      const next = [...list];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const save = () => {
    const cleaned = items
      .filter((a) => a.text.trim())
      .map((a, idx, arr) => ({
        ...a,
        text: a.text.trim().slice(0, 240),
        link: a.link.trim(),
        // Order on screen is the display order: earlier rows get a higher priority.
        priority: arr.length - idx,
        startsAt: a.startsAt ? new Date(a.startsAt).toISOString() : "",
        endsAt: a.endsAt ? new Date(a.endsAt).toISOString() : "",
      }));
    onSave(cleaned);
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-orange-50 border border-orange-200 flex items-center justify-center text-[#f97316]">
            <Megaphone className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#071527]">Website Announcements</h3>
            <p className="text-[11px] text-slate-500">
              Shown in the scrolling bar at the top of every page, in this order. Turn a message off or set dates to
              hide it; if none is live, the bar is hidden. Delete every message and save to go back to the default list.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setItems((l) => [...l, blank()])}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" /> Add
        </button>
      </div>

      {usingDefaults && (
        <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
          These are the default messages the website shows now. Edit, reorder or remove them, then press{" "}
          <strong>Save Announcements</strong> to manage them from here.
        </p>
      )}

      {items.length === 0 && (
        <p className="text-xs text-slate-400 py-6 text-center">
          No announcements. Saving an empty list brings back the default messages.
        </p>
      )}

      <div className="space-y-3">
        {items.map((a, i) => {
          const state = liveState(a);
          return (
            <div key={i} className="p-4 rounded-xl border border-slate-200 space-y-3">
              <div className="flex items-center gap-2">
                <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase ${state.tone}`}>{state.label}</span>
                <input
                  className={input}
                  value={a.text}
                  maxLength={240}
                  placeholder="Announcement text"
                  onChange={(e) => update(i, { text: e.target.value })}
                />
                <button type="button" onClick={() => move(i, -1)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer" title="Move up">
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button type="button" onClick={() => move(i, 1)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer" title="Move down">
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setItems((l) => l.filter((_, idx) => idx !== i))}
                  className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer"
                  title="Remove"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-[11px]">
                <label className="sm:col-span-2">
                  <span className="block font-semibold text-slate-600 mb-1">Link (optional)</span>
                  <input className={input} value={a.link} placeholder="/news-and-events" onChange={(e) => update(i, { link: e.target.value })} />
                </label>
                <label>
                  <span className="block font-semibold text-slate-600 mb-1">Show from</span>
                  <input type="datetime-local" className={input} value={a.startsAt} onChange={(e) => update(i, { startsAt: e.target.value })} />
                </label>
                <label>
                  <span className="block font-semibold text-slate-600 mb-1">Show until</span>
                  <input type="datetime-local" className={input} value={a.endsAt} onChange={(e) => update(i, { endsAt: e.target.value })} />
                </label>
              </div>
              <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-600">
                <input type="checkbox" checked={a.active} onChange={(e) => update(i, { active: e.target.checked })} />
                Active
              </label>
            </div>
          );
        })}
      </div>

      <div className="flex justify-end pt-2 border-t border-slate-100">
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="px-4 py-2 rounded-xl bg-[#f97316] hover:bg-[#ea580c] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          Save Announcements
        </button>
      </div>
    </div>
  );
}
