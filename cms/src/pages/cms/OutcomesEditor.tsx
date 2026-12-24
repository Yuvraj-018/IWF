import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, Plus, Save, Trash2 } from "lucide-react";
import { api } from "../../services/api";
import ReorderButtons, { moveItem } from "../../components/common/ReorderButtons";

/**
 * Outcomes page text and lists (setting "outcomes_settings"): states reached, growth over the years,
 * beneficiaries by theme, achievements per key area, and the quotes. Villages, districts and the
 * cumulative total follow Site-wide › Impact Figures.
 */
interface Growth {
  year: string;
  value: string;
}
interface Theme {
  name: string;
  count: string;
  percentage: string;
  color: string;
}
interface KeyArea {
  title: string;
  achievements: string;
}

const input =
  "w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:bg-white focus:border-[#f97316] outline-hidden";

/** "71K" → 71000, "1.2 Lakh" → 120000, "8,000+" → 8000; used only to size the chart bars. */
function amount(value: string): number {
  const n = parseFloat(value.replace(/,/g, "").match(/[\d.]+/)?.[0] || "0");
  if (/k\b|k$/i.test(value.trim())) return n * 1_000;
  if (/lakh|lac|\bl\b/i.test(value)) return n * 100_000;
  if (/crore|cr\b/i.test(value)) return n * 10_000_000;
  return n;
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="border-t border-slate-100 pt-3 space-y-2">
      <h3 className="text-xs font-bold text-slate-700">{title}</h3>
      {hint && <p className="text-[11px] text-slate-500">{hint}</p>}
      {children}
    </div>
  );
}

export default function OutcomesEditor({
  saved,
  canEdit,
  onSaved,
}: {
  saved?: Record<string, any>;
  canEdit: boolean;
  onSaved: () => void;
}) {
  const [states, setStates] = useState("");
  const [stateList, setStateList] = useState("");
  const [growth, setGrowth] = useState<Growth[]>([]);
  const [growthNote, setGrowthNote] = useState("");
  const [themes, setThemes] = useState<Theme[]>([]);
  const [areas, setAreas] = useState<KeyArea[]>([]);
  const [beneficiaryQuote, setBeneficiaryQuote] = useState("");
  const [quoteText, setQuoteText] = useState("");
  const [quoteAuthor, setQuoteAuthor] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setStates(saved?.reach?.states || "");
    setStateList((saved?.reach?.stateList || []).join("\n"));
    setGrowth((saved?.growthHistory || []).map((g: any) => ({ year: g.year || "", value: g.value || "" })));
    setGrowthNote(saved?.growthNote || "");
    setThemes(
      (saved?.themes || []).map((t: any) => ({
        name: t.name || "",
        count: t.count || "",
        percentage: String(t.percentage ?? ""),
        color: t.color || "#2563eb",
      }))
    );
    setAreas((saved?.keyAreas || []).map((a: any) => ({ title: a.title || "", achievements: (a.achievements || []).join("\n") })));
    setBeneficiaryQuote(saved?.beneficiaryQuote || "");
    setQuoteText(saved?.quoteText || "");
    setQuoteAuthor(saved?.quoteAuthor || "");
  }, [saved]);

  const save = async () => {
    const cleanGrowth = growth.filter((g) => g.year.trim() && g.value.trim());
    const max = Math.max(1, ...cleanGrowth.map((g) => amount(g.value)));
    setSaving(true);
    try {
      const res = await api.updateSetting("outcomes_settings", {
        ...(saved || {}),
        reach: {
          ...(saved?.reach || {}),
          states: states.trim(),
          stateList: stateList.split("\n").map((s) => s.trim()).filter(Boolean),
        },
        growthHistory: cleanGrowth.map((g) => {
          const num = amount(g.value);
          return { year: g.year.trim(), value: g.value.trim(), num, heightPct: Math.max(6, Math.round((num / max) * 100)) };
        }),
        growthNote: growthNote.trim(),
        themes: themes
          .filter((t) => t.name.trim())
          .map((t) => ({ name: t.name.trim(), count: t.count.trim(), percentage: Number(t.percentage) || 0, color: t.color })),
        keyAreas: areas
          .filter((a) => a.title.trim())
          .map((a) => ({ title: a.title.trim(), achievements: a.achievements.split("\n").map((s) => s.trim()).filter(Boolean) })),
        beneficiaryQuote: beneficiaryQuote.trim(),
        quoteText: quoteText.trim(),
        quoteAuthor: quoteAuthor.trim(),
      });
      if (!res?.success) throw new Error(res?.message || "Could not save");
      toast.success("Outcomes saved. The website shows them within a few minutes.");
      onSaved();
    } catch (e: any) {
      toast.error(e?.message || "Could not save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
      <div>
        <h2 className="text-sm font-bold text-slate-900">Outcomes page content</h2>
        <p className="text-[11px] text-slate-500">
          Villages, districts and the cumulative total follow Site-wide › Impact Figures.
        </p>
      </div>
      <fieldset disabled={!canEdit} className="space-y-3">
        <Section title="States reached">
          <input className={input} placeholder="e.g. 5 States" value={states} onChange={(e) => setStates(e.target.value)} />
          <textarea rows={4} className={input} placeholder="One state per line" value={stateList} onChange={(e) => setStateList(e.target.value)} />
        </Section>

        <Section title="Growth over the years (bar chart)" hint="Bar heights are worked out from the values.">
          {growth.map((g, i) => (
            <div key={i} className="flex items-center gap-2">
              <input className={input} placeholder="Year, e.g. 2024-25" value={g.year} onChange={(e) => setGrowth((l) => l.map((x, idx) => (idx === i ? { ...x, year: e.target.value } : x)))} />
              <input className={input} placeholder="Value, e.g. 71K" value={g.value} onChange={(e) => setGrowth((l) => l.map((x, idx) => (idx === i ? { ...x, value: e.target.value } : x)))} />
              <ReorderButtons index={i} count={growth.length} onMove={(d) => setGrowth((l) => moveItem(l, i, d))} />
              <button type="button" onClick={() => setGrowth((l) => l.filter((_, idx) => idx !== i))} className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          <button type="button" onClick={() => setGrowth((l) => [...l, { year: "", value: "" }])} className="text-xs font-bold text-[#f97316] flex items-center gap-1 cursor-pointer">
            <Plus className="w-3.5 h-3.5" /> Add year
          </button>
          <textarea rows={2} className={input} placeholder="Note under the chart" value={growthNote} onChange={(e) => setGrowthNote(e.target.value)} />
        </Section>

        <Section title="Beneficiaries by theme">
          {themes.map((t, i) => (
            <div key={i} className="grid grid-cols-[1fr_70px_44px_auto_auto] sm:grid-cols-[1fr_110px_70px_44px_auto_auto] items-center gap-2">
              <input className={`${input} col-span-full sm:col-span-1`} placeholder="Theme" value={t.name} onChange={(e) => setThemes((l) => l.map((x, idx) => (idx === i ? { ...x, name: e.target.value } : x)))} />
              <input className={input} placeholder="Count" value={t.count} onChange={(e) => setThemes((l) => l.map((x, idx) => (idx === i ? { ...x, count: e.target.value } : x)))} />
              <input className={input} placeholder="%" inputMode="numeric" value={t.percentage} onChange={(e) => setThemes((l) => l.map((x, idx) => (idx === i ? { ...x, percentage: e.target.value.replace(/[^\d.]/g, "") } : x)))} />
              <input type="color" className="w-10 h-8 rounded border border-slate-200" value={t.color} onChange={(e) => setThemes((l) => l.map((x, idx) => (idx === i ? { ...x, color: e.target.value } : x)))} />
              <ReorderButtons index={i} count={themes.length} onMove={(d) => setThemes((l) => moveItem(l, i, d))} />
              <button type="button" onClick={() => setThemes((l) => l.filter((_, idx) => idx !== i))} className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          <button type="button" onClick={() => setThemes((l) => [...l, { name: "", count: "", percentage: "", color: "#2563eb" }])} className="text-xs font-bold text-[#f97316] flex items-center gap-1 cursor-pointer">
            <Plus className="w-3.5 h-3.5" /> Add theme
          </button>
        </Section>

        <Section title="Achievements by key area" hint="One achievement per line. Area names must match the areas shown on the page.">
          {areas.map((a, i) => (
            <div key={i} className="space-y-1">
              <p className="text-[11px] font-bold text-slate-600">{a.title}</p>
              <textarea rows={3} className={input} value={a.achievements} onChange={(e) => setAreas((l) => l.map((x, idx) => (idx === i ? { ...x, achievements: e.target.value } : x)))} />
            </div>
          ))}
        </Section>

        <Section title="Quotes">
          <textarea rows={2} className={input} placeholder="Line under the beneficiary figures" value={beneficiaryQuote} onChange={(e) => setBeneficiaryQuote(e.target.value)} />
          <textarea rows={2} className={input} placeholder="Closing quote" value={quoteText} onChange={(e) => setQuoteText(e.target.value)} />
          <input className={input} placeholder="Quote by" value={quoteAuthor} onChange={(e) => setQuoteAuthor(e.target.value)} />
        </Section>
      </fieldset>

      {canEdit && (
        <div className="flex justify-end pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#f97316] hover:bg-[#ea580c] disabled:opacity-40 text-white text-xs font-bold"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />} Save outcomes
          </button>
        </div>
      )}
    </section>
  );
}
