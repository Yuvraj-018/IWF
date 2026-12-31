import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Inbox, Loader2, Mail, MessageSquare, RotateCcw, Search, Send, Users, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../services/api";
import Pagination from "../../components/common/Pagination";
import { usePagedList } from "../../hooks/usePagedList";
import { Can } from "../../components/common/Allowed";

interface Broadcast {
  _id: string;
  title: string;
  /** Missing on records saved before emails were sent from here. */
  audiences?: string[];
  targetAudience: string;
  recipientCount: number;
  sentCount?: number;
  failedCount?: number;
  status: "Draft" | "Queued" | "Sending" | "Delivered" | "Failed";
  pausedReason?: string;
  createdAt: string;
}

interface Audiences {
  groups: Record<string, number>;
  /** People in the chosen groups, each counted once. */
  total: number;
  optedOut: number;
  emailReady: boolean;
}

const GROUPS: [key: string, label: string, hint: string][] = [
  ["donors", "Donors", "Everyone whose donation was received"],
  ["members", "Active members", "Membership valid today"],
  ["volunteers", "Volunteers", "Approved"],
  ["mentors", "Mentors", "Approved"],
  ["partners", "Partners & sponsors", "Approved"],
  ["enquiries", "Enquiries", "Wrote through the contact form"],
];

const EMPTY = { title: "", message: "", linkLabel: "", linkUrl: "", audiences: [] as string[] };
const field = "w-full border border-slate-300 rounded-xl p-2.5 text-sm text-slate-900 bg-white focus:outline-none focus:border-[#f97316]";
const label = "block text-xs text-slate-700 font-semibold mb-1";
const people = (n: number) => `${n.toLocaleString("en-IN")} ${n === 1 ? "person" : "people"}`;
const unfinished = (b: Broadcast) => Boolean(b.audiences?.length) && (b.status === "Queued" || b.status === "Sending");

function Status({ b, sending }: { b: Broadcast; sending: boolean }) {
  const [text, tone] = !b.audiences?.length
    ? ["Saved only, not sent", "bg-slate-50 text-slate-700 border-slate-200"]
    : sending
      ? [`Sending… ${b.sentCount || 0} of ${b.recipientCount}`, "bg-blue-50 text-blue-800 border-blue-200"]
      : unfinished(b)
        ? [`Stopped at ${b.sentCount || 0} of ${b.recipientCount}`, "bg-amber-50 text-amber-800 border-amber-200"]
        : b.status === "Failed"
          ? ["Not sent", "bg-red-50 text-red-700 border-red-200"]
          : ["Sent", "bg-emerald-50 text-emerald-800 border-emerald-200"];
  return <span className={`inline-block px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${tone}`}>{text}</span>;
}

export default function CommunicationsConsole() {
  const [broadcasts, setBroadcasts] = useState<Broadcast[]>([]);
  const [loading, setLoading] = useState(true);
  const [reach, setReach] = useState<Audiences | null>(null);
  const [counting, setCounting] = useState(false);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<"test" | "save" | null>(null);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const here = useRef(true);
  const set = (change: Partial<typeof EMPTY>) => {
    setForm((f) => ({ ...f, ...change }));
    setConfirming(false);
  };

  useEffect(() => {
    here.current = true;
    api
      .listBroadcasts()
      .then((res) => setBroadcasts(res.data || []))
      .catch((error) => toast.error(error.message || "Could not load the broadcasts."))
      .finally(() => setLoading(false));
    return () => {
      here.current = false;
    };
  }, []);

  const chosen = form.audiences.join(",");
  const count = useCallback(
    () =>
      api
        .getBroadcastAudiences(chosen ? chosen.split(",") : [])
        .then((res) => res.data as Audiences),
    [chosen]
  );
  useEffect(() => {
    let current = true;
    setCounting(true);
    count()
      .then((data) => current && setReach(data))
      .catch((error) => current && toast.error(error.message || "Could not count the recipients."))
      .finally(() => current && setCounting(false));
    return () => {
      current = false;
    };
  }, [count]);

  const put = (b: Broadcast) => setBroadcasts((list) => (list.some((x) => x._id === b._id) ? list.map((x) => (x._id === b._id ? b : x)) : [b, ...list]));

  /** Asks the server for one part after another. Leaving the page only pauses it. */
  const send = async (b: Broadcast, retryFailed = false) => {
    setSendingId(b._id);
    try {
      let now = b;
      do {
        const res = await api.sendBroadcast(b._id, retryFailed);
        retryFailed = false;
        now = res.data;
        if (!here.current) return;
        put(now);
      } while (unfinished(now) && !now.pausedReason);
      if (now.pausedReason) toast.error(now.pausedReason);
      else if (now.failedCount) toast.warning(`Sent to ${people(now.sentCount || 0)}. ${now.failedCount} could not be sent.`);
      else toast.success(`Sent to ${people(now.sentCount || 0)}.`);
    } catch (error: any) {
      if (here.current) toast.error(error.message || "Sending stopped. Press Continue sending.");
    } finally {
      if (here.current) setSendingId(null);
    }
  };

  const content = () => ({
    title: form.title.trim(),
    message: form.message.trim(),
    link: form.linkUrl.trim() ? { url: form.linkUrl.trim(), label: form.linkLabel.trim() } : undefined,
  });

  const sendTest = async () => {
    if (!form.title.trim() || !form.message.trim()) return void toast.error("Please write a subject and a message.");
    setBusy("test");
    try {
      toast.success((await api.sendTestBroadcast(content())).message);
    } catch (error: any) {
      toast.error(error.message || "The test email was not sent.");
    } finally {
      setBusy(null);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.audiences.length) return void toast.error("Please choose who should get the email.");
    if (!reach?.total) return void toast.error("There is nobody with an email address in the chosen groups.");
    if (!confirming) return setConfirming(true);
    setBusy("save");
    try {
      const res = await api.createBroadcast({ ...content(), audiences: form.audiences, expectedRecipients: reach.total });
      put(res.data);
      setOpen(false);
      setConfirming(false);
      setForm(EMPTY);
      void send(res.data);
    } catch (error: any) {
      toast.error(error.message || "The broadcast was not sent.");
      setConfirming(false);
      count().then(setReach).catch(() => undefined);
    } finally {
      setBusy(null);
    }
  };

  const word = search.trim().toLowerCase();
  const filtered = broadcasts.filter((b) => `${b.title} ${b.targetAudience}`.toLowerCase().includes(word));
  const paged = usePagedList(filtered, 10, filtered.length);
  const sentTotal = broadcasts.reduce((sum, b) => sum + (b.sentCount || 0), 0);
  const card = "bg-white rounded-2xl border border-slate-200 p-5 shadow-xs";

  return (
    <div className="space-y-5 max-w-7xl mx-auto pb-12 font-sans">
      <div className="rounded-2xl bg-white border border-slate-200 p-6 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-[#071527] flex items-center justify-center shrink-0">
            <MessageSquare className="w-8 h-8 text-[#f97316]" />
          </div>
          <div>
            <h1 className="text-xl md:text-2xl font-black text-[#071527] tracking-tight">Broadcasts</h1>
            <p className="text-xs text-slate-600 mt-1">Send a newsletter, appeal or notice by email to donors, members, volunteers and others.</p>
          </div>
        </div>
        <Can do="comms.broadcast:create">
          <button
            type="button"
            onClick={() => setOpen(true)}
            disabled={!reach?.emailReady}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#c2410c] hover:bg-[#9a3412] text-white text-xs font-bold transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Send className="w-4 h-4" /> New broadcast
          </button>
        </Can>
      </div>

      {reach && !reach.emailReady && (
        <p className="px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
          Email is not set up on the server, so nothing can be sent. Add the mailbox (SMTP_USER and SMTP_PASS) to the backend's settings.
        </p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {(
          [
            ["Broadcasts", broadcasts.length, `${sentTotal.toLocaleString("en-IN")} emails sent in all`, Send],
            ["Unsubscribed", reach?.optedOut, "Left out of every broadcast", Users],
            ["Email sending", reach && (reach.emailReady ? "Ready" : "Not set up"), "SMS and WhatsApp cannot be sent from here", reach?.emailReady ? CheckCircle2 : Mail],
          ] as const
        ).map(([name, value, note, Icon]) => (
          <div key={name} className={card}>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-slate-600">{name}</span>
              <Icon className="w-4 h-4 text-[#c2410c]" />
            </div>
            <p className="text-2xl font-black text-[#071527]">{(name === "Broadcasts" && loading) || value == null ? "—" : value}</p>
            <p className="text-[11px] text-slate-600 mt-1">{note}</p>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-[#071527]">History</h2>
          <div className="relative w-64 max-w-full">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              aria-label="Search broadcasts"
              placeholder="Search broadcasts"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-slate-300 text-xs focus:outline-none focus:border-[#f97316]"
            />
          </div>
        </div>

        {loading ? (
          <div className="h-24 bg-slate-100 animate-pulse rounded-xl" />
        ) : !filtered.length ? (
          <div className="py-14 text-center flex flex-col items-center gap-2">
            <Inbox className="w-8 h-8 text-slate-400" />
            <p className="text-xs font-semibold text-slate-700">{word ? "No broadcast matches your search." : "No broadcast sent yet."}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-600 font-bold">
                  <th className="pb-3 pr-4">Subject</th>
                  <th className="pb-3 pr-4">Sent to</th>
                  <th className="pb-3 pr-4">People</th>
                  <th className="pb-3 pr-4">Date</th>
                  <th className="pb-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paged.pageItems.map((b) => (
                  <tr key={b._id} className="align-top">
                    <td className="py-4 pr-4 font-bold text-[#071527] min-w-48">{b.title}</td>
                    <td className="py-4 pr-4 text-slate-700">{b.targetAudience}</td>
                    <td className="py-4 pr-4 text-slate-900 font-semibold">{b.recipientCount.toLocaleString("en-IN")}</td>
                    <td className="py-4 pr-4 text-slate-700 whitespace-nowrap">
                      {new Date(b.createdAt).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })}
                    </td>
                    <td className="py-4 space-y-1.5">
                      <Status b={b} sending={sendingId === b._id} />
                      {b.pausedReason && sendingId !== b._id && <p className="text-[11px] text-amber-800 max-w-64">{b.pausedReason}</p>}
                      {Boolean(b.failedCount) && <p className="text-[11px] text-red-700">{people(b.failedCount!)} not reached</p>}
                      <Can do="comms.broadcast:create">
                        {!sendingId && unfinished(b) && (
                          <button type="button" onClick={() => send(b)} className="flex items-center gap-1 text-[11px] font-bold text-[#c2410c] hover:underline cursor-pointer">
                            <Send className="w-3 h-3" /> Continue sending
                          </button>
                        )}
                        {!sendingId && !unfinished(b) && Boolean(b.failedCount) && (
                          <button type="button" onClick={() => send(b, true)} className="flex items-center gap-1 text-[11px] font-bold text-[#c2410c] hover:underline cursor-pointer">
                            <RotateCcw className="w-3 h-3" /> Try those again
                          </button>
                        )}
                      </Can>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pagination page={paged.page} pages={paged.pages} total={paged.total} limit={paged.limit} onPageChange={paged.setPage} className="px-4 pb-4" />
          </div>
        )}
        {sendingId && <p className="text-xs text-blue-800">Keep this page open until sending is finished. If it closes, press Continue sending later.</p>}
      </div>

      {open && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={submit}
            role="dialog"
            aria-modal="true"
            aria-labelledby="broadcast-title"
            className="bg-white rounded-2xl shadow-xl max-w-xl w-full max-h-[92vh] overflow-y-auto p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 id="broadcast-title" className="text-base font-bold text-[#071527]">New broadcast</h2>
              <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="text-slate-600 hover:text-slate-900 p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <fieldset>
              <legend className={label}>Who gets it</legend>
              <div className="grid sm:grid-cols-2 gap-2">
                {GROUPS.map(([key, name, hint]) => (
                  <label key={key} className="flex items-start gap-2.5 p-2.5 rounded-xl border border-slate-200 cursor-pointer has-checked:border-[#c2410c] has-checked:bg-orange-50">
                    <input
                      type="checkbox"
                      checked={form.audiences.includes(key)}
                      onChange={(e) => set({ audiences: e.target.checked ? [...form.audiences, key] : form.audiences.filter((a) => a !== key) })}
                      className="mt-0.5 accent-[#c2410c]"
                    />
                    <span className="text-xs text-slate-900">
                      <b>{name}</b> ({reach?.groups[key] ?? "…"})
                      <span className="block text-[11px] text-slate-600">{hint}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div>
              <label className={label} htmlFor="broadcast-subject">Subject</label>
              <input id="broadcast-subject" required maxLength={150} dir="auto" value={form.title} onChange={(e) => set({ title: e.target.value })} className={field} />
            </div>
            <div>
              <label className={label} htmlFor="broadcast-message">Message</label>
              <textarea id="broadcast-message" required rows={7} maxLength={10000} dir="auto" value={form.message} onChange={(e) => set({ message: e.target.value })} className={field} />
              <p className="text-[11px] text-slate-600 mt-1">"Dear (name)," is added at the top, and both office addresses at the bottom. Leave an empty line between paragraphs.</p>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className={label} htmlFor="broadcast-link">Button link (optional)</label>
                <input id="broadcast-link" type="url" placeholder="https://" value={form.linkUrl} onChange={(e) => set({ linkUrl: e.target.value })} className={field} />
              </div>
              <div>
                <label className={label} htmlFor="broadcast-link-label">Text on the button</label>
                <input id="broadcast-link-label" maxLength={60} placeholder="Read more" value={form.linkLabel} onChange={(e) => set({ linkLabel: e.target.value })} className={field} />
              </div>
            </div>

            {confirming && (
              <p role="alert" className="px-3 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                This email goes to {people(reach?.total || 0)} now and cannot be called back. Press the button again to send it.
              </p>
            )}
            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button type="button" onClick={sendTest} disabled={busy !== null} className="mr-auto px-4 py-2 rounded-xl border border-slate-300 text-slate-800 text-xs font-bold hover:bg-slate-50 cursor-pointer disabled:opacity-50">
                {busy === "test" ? "Sending test…" : "Send a test to me"}
              </button>
              <button type="button" onClick={() => setOpen(false)} className="px-4 py-2 rounded-xl border border-slate-300 text-slate-800 text-xs font-bold hover:bg-slate-50 cursor-pointer">
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy !== null || counting || sendingId !== null}
                className="px-4 py-2 rounded-xl bg-[#c2410c] hover:bg-[#9a3412] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {busy === "save" || counting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                {confirming ? `Yes, send to ${people(reach?.total || 0)}` : form.audiences.length ? `Send to ${people(reach?.total || 0)}` : "Send"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
