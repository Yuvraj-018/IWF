import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, Download, Loader2, Plus, Search, Upload } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../services/api";
import { getClientUrl } from "../../services/config";
import { saveBlob } from "../../services/saveBlob";
import { useAuth } from "../../context/AuthContext";

/**
 * Site-wide › Languages. English is the master text; a translation belongs to the English it replaces.
 * - Setting "languages": which languages the website offers, and how each behaves.
 * - /translations: wording staff wrote or approved. Only approved wording reaches the website.
 * The list of texts, and the translations that came with the website, are read from the website itself.
 */
interface Language {
  code: string;
  name: string;
  nativeName: string;
  dir: "ltr" | "rtl";
  font: string;
  enabled: boolean;
  showDrafts: boolean;
  autoFill: boolean;
}
type Status = "reviewed" | "draft" | "missing";
interface Row {
  section: string;
  source: string;
  text: string;
  status: Status;
}

const PER_PAGE = 40;
const SECTION_NAMES: Record<string, string> = {
  common: "Common words and buttons", navigation: "Menu and footer", homepage: "Homepage", forms: "Forms", validation: "Form messages",
  donation: "Donation", membership: "Membership", volunteer: "Volunteer", mentor: "Mentor", partnership: "Partnership",
  sponsorship: "Sponsorship", careers: "Careers", contact: "Contact", account: "My Account", verify: "Verify page", emails: "Emails",
  about: "About", getInvolved: "Get Involved", programmes: "Programmes", campaigns: "Campaigns", community: "Community", media: "Media",
  legal: "Policies and legal", places: "States and districts", added: "Added here",
};
const STATUS: Record<Status, { label: string; cls: string }> = {
  reviewed: { label: "Approved", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  draft: { label: "Not checked", cls: "bg-amber-50 text-amber-800 border-amber-200" },
  missing: { label: "Missing", cls: "bg-slate-100 text-slate-600 border-slate-200" },
};
const holes = (s: string) => (s.match(/\{\d*\}/g) || []).length;
const tidy = (s: string) => s.replace(/\s+/g, " ").trim();
const box = "px-2.5 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 outline-none focus:border-[#f97316]";

async function fromWebsite(file: string): Promise<any> {
  const res = await fetch(`${getClientUrl()}/i18n/${file}.json`, { cache: "no-cache" });
  if (!res.ok || !/json/.test(res.headers.get("content-type") || "")) throw new Error("not there");
  return res.json();
}

const csvCell = (v: string) => `"${(/^[=+\-@\t]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
function readCsv(text: string): string[][] {
  const rows: string[][] = [[]];
  let cell = "";
  let quoted = false;
  const s = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') (cell += '"'), i++;
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") rows[rows.length - 1].push(cell), (cell = "");
    else if (c === "\n") rows[rows.length - 1].push(cell), (cell = ""), rows.push([]);
    else if (c !== "\r") cell += c;
  }
  rows[rows.length - 1].push(cell);
  return rows.map((r) => r.map((v) => (/^'[=+\-@\t]/.test(v) ? v.slice(1) : v)));
}

export default function LanguagesManager() {
  const { can } = useAuth();
  const canEdit = can("cms.settings:edit");
  const [languages, setLanguages] = useState<Language[]>([]);
  const [defaultCode, setDefaultCode] = useState("en");
  const [english, setEnglish] = useState<Record<string, string[]>>({});
  const [problem, setProblem] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [section, setSection] = useState("");
  const [status, setStatus] = useState<"" | Status>("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [adding, setAdding] = useState<Language | null>(null);
  const [extra, setExtra] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    (async () => {
      const [settings, builtIn, en] = await Promise.all([
        api.getSettings({ force: true }).catch(() => null) as Promise<any>,
        fromWebsite("languages").catch(() => []),
        fromWebsite("en").catch(() => null),
      ]);
      if (!settings?.success || !en) {
        setProblem(!settings?.success ? "The saved settings could not be loaded. Please reload the page." : `The website's list of texts could not be read from ${getClientUrl() || "the website"}.`);
        setLoading(false);
        return;
      }
      const saved = settings.data?.languages || {};
      const list: Language[] = builtIn.map((l: Language) => ({ ...l, ...(saved.list || []).find((s: Language) => s.code === l.code) }));
      for (const s of saved.list || []) if (!list.some((l) => l.code === s.code)) list.push(s);
      setLanguages(list);
      setDefaultCode(saved.default || "en");
      setEnglish(en);
      setCode(list.find((l) => l.code === "hi" && l.enabled)?.code || list.find((l) => l.code !== "en")?.code || "");
      setLoading(false);
    })();
  }, []);

  useEffect(() => {
    if (!code || loading) return;
    let alive = true;
    setRows(null);
    setEdits({});
    Promise.all([fromWebsite(code).catch(() => ({})), api.getTranslations(code)])
      .then(([file, saved]: [any, any[]]) => {
        if (!alive) return;
        const shipped: Record<string, string> = Object.assign({}, ...Object.values(file));
        const own = new Map(saved.map((s) => [s.source, s]));
        const row = (sec: string, source: string): Row => {
          const s = own.get(source);
          own.delete(source);
          const text = s?.text || shipped[source] || "";
          return { section: sec, source, text, status: s ? s.status : text ? "draft" : "missing" };
        };
        const all = Object.entries(english).flatMap(([sec, list]) => list.map((source) => row(sec, source)));
        for (const source of [...own.keys()]) all.push(row("added", source));
        setRows(all);
      })
      .catch((err) => alive && (setRows([]), toast.error(err.message)));
    return () => {
      alive = false;
    };
  }, [code, loading, english]);

  useEffect(() => setPage(1), [code, section, status, query]);

  const saveLanguages = async (list: Language[], def = defaultCode) => {
    setBusy(true);
    try {
      const res = await api.updateSetting("languages", { default: def, list });
      if (!res?.success) throw new Error(res?.message || "Could not save");
      setLanguages(list);
      setDefaultCode(def);
      toast.success("Languages saved. The website uses them within a minute.");
      return true;
    } catch (err: any) {
      toast.error(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const change = (c: string, patch: Partial<Language>) => saveLanguages(languages.map((l) => (l.code === c ? { ...l, ...patch } : l)));

  const addLanguage = async () => {
    const l = adding!;
    const c = l.code.trim();
    if (!/^[a-z]{2,3}(-[A-Za-z]{2,8})?$/.test(c)) return toast.error("Enter the language code, e.g. fa for Persian.");
    if (languages.some((x) => x.code === c)) return toast.error("This language is already in the list.");
    if (!l.name.trim() || !l.nativeName.trim()) return toast.error("Enter the name in English and in the language itself.");
    if (await saveLanguages([...languages, { ...l, code: c, name: l.name.trim(), nativeName: l.nativeName.trim(), font: l.font.trim() }])) {
      setAdding(null);
      setCode(c);
    }
  };

  const save = async (list: { source: string; text: string; status: Status }[], message?: string) => {
    const wrong = list.find((e) => e.text && holes(e.source) !== holes(e.text));
    if (wrong) return toast.error(`Keep every {} of the English in the translation: "${wrong.source.slice(0, 80)}"`);
    if (!list.length) return;
    setBusy(true);
    try {
      const entries = list.map((e) => ({ ...e, source: tidy(e.source), text: e.text.trim() }));
      for (let i = 0; i < entries.length; i += 500) await api.saveTranslations(code, entries.slice(i, i + 500));
      const done = new Map(entries.map((e) => [e.source, e]));
      setRows((now) => {
        const listed = new Set((now || []).map((r) => r.source));
        const next = (now || []).map((r) => {
          const e = done.get(r.source);
          return e ? { ...r, text: e.text, status: (e.text ? e.status : "missing") as Status } : r;
        });
        return [...next, ...entries.filter((e) => e.text && !listed.has(e.source)).map((e) => ({ section: "added", ...e }))];
      });
      setEdits((now) => Object.fromEntries(Object.entries(now).filter(([k]) => !entries.some((e) => e.source === k))));
      toast.success(message || (entries.length === 1 ? "Saved" : `${entries.length} texts saved`));
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const inSection = useMemo(() => (rows || []).filter((r) => !section || r.section === section), [rows, section]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return inSection.filter((r) => (!status || r.status === status) && (!q || r.source.toLowerCase().includes(q) || r.text.toLowerCase().includes(q)));
  }, [inSection, status, query]);
  const count = (list: Row[], s: Status) => list.filter((r) => r.status === s).length;
  const percent = (n: number, of: number) => (of ? Math.floor((n / of) * 100) : 0);
  const current = languages.find((l) => l.code === code);
  const pages = Math.max(1, Math.ceil(shown.length / PER_PAGE));
  const unchecked = shown.filter((r) => r.status === "draft" && !(r.source in edits));

  const exportCsv = () => {
    const lines = [["Section", "English", current?.name || code, "Status"], ...shown.map((r) => [SECTION_NAMES[r.section] || r.section, r.source, r.text, STATUS[r.status].label])];
    saveBlob(new Blob(["\uFEFF" + lines.map((l) => l.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }), `translations-${code}${section ? `-${section}` : ""}.csv`);
  };
  const importCsv = async (file: File) => {
    const [head, ...body] = readCsv(await file.text());
    const e = head.findIndex((h) => /^english$/i.test(h.trim()));
    const s = head.findIndex((h) => /^status$/i.test(h.trim()));
    if (e < 0 || head.length < e + 2) return toast.error('The file needs an "English" column with the translation in the next column, as in the download.');
    const now = new Map((rows || []).map((r) => [r.source, r]));
    const list = body
      .filter((r) => r[e]?.trim() && r[e + 1]?.trim())
      .map((r) => ({ source: tidy(r[e]), text: r[e + 1].trim(), status: (s >= 0 && /^(approved|reviewed)$/i.test(r[s]?.trim() || "") ? "reviewed" : "draft") as Status }))
      .filter((r) => now.get(r.source)?.text !== r.text || now.get(r.source)?.status !== r.status);
    if (!list.length) return toast.info("Nothing in the file differs from what is saved.");
    await save(list, `${list.length} texts taken from the file`);
  };

  if (loading) return <div className="p-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-orange-500" /></div>;
  if (problem) {
    return (
      <p role="alert" className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900 flex gap-2">
        <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" /> {problem}
      </p>
    );
  }

  const tick = (l: Language, key: "enabled" | "showDrafts" | "autoFill", label: string) => (
    <input
      type="checkbox"
      aria-label={`${l.name}: ${label}`}
      checked={l[key]}
      disabled={!canEdit || busy || (key === "enabled" && l.code === defaultCode)}
      onChange={(e) => change(l.code, { [key]: e.target.checked })}
      className="w-4 h-4 accent-[#f97316] cursor-pointer disabled:opacity-50"
    />
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-extrabold text-[#071527]">Languages</h1>
        <p className="text-xs text-slate-500 mt-1 max-w-3xl">
          English is the master text. A visitor sees your approved translation first, then the unchecked one that came with the website, then Google's, and
          English if there is none. Answers people choose in a form are always saved in English.
        </p>
      </div>

      <section className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 text-slate-500 text-left">
            <tr>
              {["Language", "Code", "Direction", "On the website", "Show unchecked translations", "Fill the rest with Google", "Default"].map((h) => (
                <th key={h} className="px-4 py-2.5 font-semibold">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {languages.map((l) => (
              <tr key={l.code} className="border-t border-slate-100">
                <td className="px-4 py-2.5 font-semibold text-slate-800 whitespace-nowrap">{l.name} {l.nativeName !== l.name && <span className="font-normal text-slate-500">· {l.nativeName}</span>}</td>
                <td className="px-4 py-2.5 font-mono text-slate-500">{l.code}</td>
                <td className="px-4 py-2.5 text-slate-600">{l.dir === "rtl" ? "Right to left" : "Left to right"}</td>
                <td className="px-4 py-2.5">{l.code === "en" ? "Always" : tick(l, "enabled", "on the website")}</td>
                <td className="px-4 py-2.5">{l.code !== "en" && tick(l, "showDrafts", "show unchecked translations")}</td>
                <td className="px-4 py-2.5">{l.code !== "en" && tick(l, "autoFill", "fill the rest with Google")}</td>
                <td className="px-4 py-2.5">
                  <input type="radio" name="default-language" aria-label={`${l.name}: default`} checked={defaultCode === l.code} disabled={!canEdit || busy || !l.enabled} onChange={() => saveLanguages(languages, l.code)} className="w-4 h-4 accent-[#f97316] cursor-pointer" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {canEdit && (
          <div className="p-4 border-t border-slate-100">
            {adding ? (
              <div className="flex flex-wrap items-end gap-2 text-xs">
                {([["code", "Code (e.g. fa)", "w-24"], ["name", "Name in English", "w-40"], ["nativeName", "Name in the language", "w-40"], ["font", "Google font (optional)", "w-48"]] as const).map(([k, label, w]) => (
                  <label key={k} className="space-y-1 text-slate-600">
                    <span className="block">{label}</span>
                    <input value={adding[k]} onChange={(e) => setAdding({ ...adding, [k]: e.target.value })} className={`${box} ${w}`} />
                  </label>
                ))}
                <label className="space-y-1 text-slate-600">
                  <span className="block">Direction</span>
                  <select value={adding.dir} onChange={(e) => setAdding({ ...adding, dir: e.target.value as "ltr" | "rtl" })} className={box}>
                    <option value="ltr">Left to right</option>
                    <option value="rtl">Right to left</option>
                  </select>
                </label>
                <button type="button" onClick={addLanguage} disabled={busy} className="px-3.5 py-2 rounded-lg bg-[#071527] text-white font-bold cursor-pointer disabled:opacity-50">Add language</button>
                <button type="button" onClick={() => setAdding(null)} className="px-3.5 py-2 rounded-lg border border-slate-200 font-bold cursor-pointer">Cancel</button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAdding({ code: "", name: "", nativeName: "", dir: "ltr", font: "", enabled: true, showDrafts: true, autoFill: true })}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#c2410c] hover:underline cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add a language
              </button>
            )}
          </div>
        )}
      </section>

      <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Language to translate" value={code} onChange={(e) => setCode(e.target.value)} className={`${box} font-bold`}>
            {languages.filter((l) => l.code !== "en").map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
          </select>
          <select aria-label="Section" value={section} onChange={(e) => setSection(e.target.value)} className={box}>
            <option value="">All sections ({percent(count(rows || [], "reviewed"), (rows || []).length)}% approved)</option>
            {[...Object.keys(english), "added"].map((s) => {
              const list = (rows || []).filter((r) => r.section === s);
              return (list.length > 0 || s === section) && (
                <option key={s} value={s}>{SECTION_NAMES[s] || s} ({percent(count(list, "reviewed"), list.length)}% of {list.length} approved)</option>
              );
            })}
          </select>
          <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value as any)} className={box}>
            <option value="">Any status</option>
            {(Object.keys(STATUS) as Status[]).map((s) => <option key={s} value={s}>{STATUS[s].label} ({count(inSection, s)})</option>)}
          </select>
          <label className="relative flex-1 min-w-48">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search texts" placeholder="Search English or translation" className={`${box} w-full pl-8`} />
          </label>
          <button type="button" onClick={exportCsv} disabled={!shown.length} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-bold cursor-pointer disabled:opacity-50">
            <Download className="w-3.5 h-3.5" /> Download ({shown.length})
          </button>
          {canEdit && (
            <>
              <button type="button" onClick={() => fileInput.current?.click()} disabled={busy || !rows} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-bold cursor-pointer disabled:opacity-50">
                <Upload className="w-3.5 h-3.5" /> Upload
              </button>
              <input ref={fileInput} type="file" accept=".csv,text/csv" aria-label="Upload translations" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) importCsv(f); }} />
            </>
          )}
        </div>

        {rows && (
          <div className="space-y-1.5">
            <div className="h-2 rounded-full bg-slate-100 overflow-hidden flex" aria-hidden="true">
              <div className="bg-emerald-500" style={{ width: `${percent(count(inSection, "reviewed"), inSection.length)}%` }} />
              <div className="bg-amber-400" style={{ width: `${percent(count(inSection, "draft"), inSection.length)}%` }} />
            </div>
            <p className="text-[11px] text-slate-500">
              {count(inSection, "reviewed")} approved, {count(inSection, "draft")} not checked, {count(inSection, "missing")} missing, of {inSection.length} texts.
              {section === "emails" && " An acknowledgement email goes out in this language only when all of its texts are approved; until then it is sent in English."}
              {section === "legal" && " Have policies and legal wording approved by an authorised person before approving them here."}
            </p>
          </div>
        )}

        {canEdit && unchecked.length > 0 && section && (
          <button
            type="button"
            disabled={busy}
            onClick={() => window.confirm(`Approve ${unchecked.length} unchecked ${current?.name} texts? Do this only after someone who reads ${current?.name} has checked them.`) && save(unchecked.map((r) => ({ ...r, status: "reviewed" as Status })))}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 hover:underline cursor-pointer disabled:opacity-50"
          >
            <Check className="w-3.5 h-3.5" /> Approve the {unchecked.length} unchecked texts listed
          </button>
        )}

        {!rows ? (
          <div className="p-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-orange-500" /></div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {shown.slice((page - 1) * PER_PAGE, page * PER_PAGE).map((r) => {
              const text = edits[r.source] ?? r.text;
              const changed = text !== r.text;
              return (
                <li key={r.source} className="py-3 grid md:grid-cols-2 gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="text-slate-800 break-words whitespace-pre-line">{r.source}</p>
                    <span className={`inline-block mt-1.5 px-2 py-0.5 rounded-full border text-[10px] font-bold ${STATUS[r.status].cls}`}>{STATUS[r.status].label}</span>
                    {!section && <span className="ml-2 text-[11px] text-slate-400">{SECTION_NAMES[r.section] || r.section}</span>}
                  </div>
                  <div className="min-w-0 space-y-1.5">
                    <textarea
                      aria-label={`${current?.name}: ${r.source.slice(0, 60)}`}
                      lang={code}
                      dir={current?.dir}
                      value={text}
                      readOnly={!canEdit}
                      rows={r.source.length > 90 ? 3 : 1}
                      onChange={(e) => setEdits({ ...edits, [r.source]: e.target.value })}
                      className={`${box} w-full text-sm`}
                    />
                    {canEdit && (changed || r.status === "draft") && (
                      <div className="flex gap-3">
                        {text.trim() && (
                          <button type="button" disabled={busy} onClick={() => save([{ source: r.source, text, status: "reviewed" }])} className="font-bold text-emerald-700 hover:underline cursor-pointer disabled:opacity-50">
                            {changed ? "Save and approve" : "Approve"}
                          </button>
                        )}
                        {changed && (
                          <button type="button" disabled={busy} onClick={() => save([{ source: r.source, text, status: "draft" }])} className="font-bold text-slate-600 hover:underline cursor-pointer disabled:opacity-50">
                            {text.trim() ? "Save without approving" : "Remove translation"}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
            {!shown.length && <li className="py-8 text-center text-xs text-slate-500">No texts match.</li>}
          </ul>
        )}

        {pages > 1 && (
          <div className="flex items-center justify-center gap-3 text-xs">
            <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)} className="px-3 py-1.5 rounded-lg border border-slate-200 font-bold cursor-pointer disabled:opacity-40">Previous</button>
            <span className="text-slate-500">Page {page} of {pages}</span>
            <button type="button" disabled={page === pages} onClick={() => setPage(page + 1)} className="px-3 py-1.5 rounded-lg border border-slate-200 font-bold cursor-pointer disabled:opacity-40">Next</button>
          </div>
        )}

        {canEdit && rows && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const source = tidy(extra);
              if (!source) return;
              if (!rows.some((r) => r.source === source)) setRows([...rows, { section: "added", source, text: "", status: "missing" }]);
              setSection("");
              setStatus("");
              setQuery(source);
              setExtra("");
            }}
            className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2 text-xs"
          >
            <label htmlFor="extra-text" className="text-slate-600">A text you wrote in the CMS (news, a changed heading):</label>
            <input id="extra-text" value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="Paste the English exactly as on the page" className={`${box} flex-1 min-w-56`} />
            <button type="submit" className="px-3 py-2 rounded-lg border border-slate-200 font-bold cursor-pointer">Translate it</button>
          </form>
        )}
      </section>
    </div>
  );
}
