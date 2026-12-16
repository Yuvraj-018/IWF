import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Loader2, Plus, Save, Trash2 } from "lucide-react";
import { api } from "../../services/api";

/**
 * Offices and key contact people on the website's Contact page (setting "contact_offices").
 * The contact form's "which office" list is built from the same offices.
 */
export interface Office {
  id: string;
  badge: string;
  city: string;
  role: string;
  address: string;
  inCharge: string;
  phone: string;
  email: string;
  timing: string;
  mapUrl: string;
  color: string;
}
export interface ContactPerson {
  id: string;
  name: string;
  title: string;
  phone: string;
  email: string;
  color: string;
}

export const OFFICE_COLORS = ["green", "purple", "blue", "amber", "rose", "teal"] as const;
const SWATCH: Record<string, string> = {
  green: "#15803d", purple: "#7c3aed", blue: "#1d4ed8", amber: "#d97706", rose: "#e11d48", teal: "#0d9488",
};

const newId = () => Math.random().toString(36).slice(2, 10);
const blankOffice = (): Office => ({
  id: newId(), badge: "", city: "", role: "", address: "", inCharge: "", phone: "", email: "", timing: "", mapUrl: "", color: "blue",
});
const blankPerson = (): ContactPerson => ({ id: newId(), name: "", title: "", phone: "", email: "", color: "blue" });

const input =
  "w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:bg-white focus:border-[#f97316] outline-hidden";

function move<T>(list: T[], i: number, dir: -1 | 1): T[] {
  const j = i + dir;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

function ColorPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="flex gap-1.5">
      {OFFICE_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          title={c}
          onClick={() => onChange(c)}
          className={`w-5 h-5 rounded-full border-2 cursor-pointer ${value === c ? "border-slate-900" : "border-white"}`}
          style={{ backgroundColor: SWATCH[c] }}
        />
      ))}
    </div>
  );
}

export default function ContactOfficesEditor({
  saved,
  canEdit,
  onSaved,
}: {
  saved?: { offices?: Office[]; persons?: ContactPerson[] };
  canEdit: boolean;
  onSaved: () => void;
}) {
  const [offices, setOffices] = useState<Office[]>([]);
  const [persons, setPersons] = useState<ContactPerson[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setOffices((saved?.offices || []).map((o) => ({ ...blankOffice(), ...o })));
    setPersons((saved?.persons || []).map((p) => ({ ...blankPerson(), ...p })));
  }, [saved]);

  const setOffice = (i: number, patch: Partial<Office>) => setOffices((l) => l.map((o, idx) => (idx === i ? { ...o, ...patch } : o)));
  const setPerson = (i: number, patch: Partial<ContactPerson>) => setPersons((l) => l.map((p, idx) => (idx === i ? { ...p, ...patch } : p)));

  const save = async () => {
    const cleanOffices = offices.filter((o) => o.city.trim() || o.address.trim());
    const cleanPersons = persons.filter((p) => p.name.trim());
    if (cleanOffices.some((o) => !o.city.trim() || !o.address.trim())) {
      toast.error("Every office needs a city and an address.");
      return;
    }
    setSaving(true);
    try {
      const res = await api.updateSetting("contact_offices", { offices: cleanOffices, persons: cleanPersons });
      if (res?.success) {
        toast.success("Offices and contacts saved. The website updates within a few minutes.");
        onSaved();
      } else toast.error(res?.message || "Could not save.");
    } catch (e: any) {
      toast.error(e?.message || "Could not save.");
    } finally {
      setSaving(false);
    }
  };

  const field = (label: string, el: React.ReactNode, wide = false) => (
    <label className={wide ? "md:col-span-2" : ""}>
      <span className="block text-[11px] font-semibold text-slate-600 mb-1">{label}</span>
      {el}
    </label>
  );

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[#071527]">Offices &amp; key contacts</h3>
          <p className="text-[11px] text-slate-500">
            The office cards and contact people on the Contact page, in this order. The contact form's office list uses
            the same offices.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-[#f97316] hover:bg-[#ea580c] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save
          </button>
        )}
      </div>

      <fieldset disabled={!canEdit} className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">Offices ({offices.length})</h4>
          <button type="button" onClick={() => setOffices((l) => [...l, blankOffice()])} className="text-xs font-bold text-[#f97316] flex items-center gap-1 cursor-pointer">
            <Plus className="w-3.5 h-3.5" /> Add office
          </button>
        </div>
        {offices.length === 0 && <p className="text-xs text-slate-400">No offices saved. The Contact page hides this section.</p>}
        {offices.map((o, i) => (
          <div key={o.id} className="rounded-xl border border-slate-200 p-4 space-y-3" style={{ borderLeft: `4px solid ${SWATCH[o.color] || SWATCH.blue}` }}>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-black px-2 py-0.5 rounded bg-slate-100">{String(i + 1).padStart(2, "0")}</span>
              <span className="text-xs font-bold text-slate-700 flex-1 truncate">{o.city || "New office"}</span>
              <ColorPicker value={o.color} onChange={(c) => setOffice(i, { color: c })} />
              <button type="button" onClick={() => setOffices((l) => move(l, i, -1))} className="p-1 rounded hover:bg-slate-100 cursor-pointer" title="Move up"><ArrowUp className="w-3.5 h-3.5" /></button>
              <button type="button" onClick={() => setOffices((l) => move(l, i, 1))} className="p-1 rounded hover:bg-slate-100 cursor-pointer" title="Move down"><ArrowDown className="w-3.5 h-3.5" /></button>
              <button type="button" onClick={() => setOffices((l) => l.filter((_, idx) => idx !== i))} className="p-1 rounded bg-rose-50 text-rose-600 hover:bg-rose-100 cursor-pointer" title="Remove"><Trash2 className="w-3.5 h-3.5" /></button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {field("Badge (e.g. Registered Office)", <input className={input} value={o.badge} onChange={(e) => setOffice(i, { badge: e.target.value })} />)}
              {field("City, State", <input className={input} value={o.city} onChange={(e) => setOffice(i, { city: e.target.value })} />)}
              {field("What this office does", <input className={input} value={o.role} onChange={(e) => setOffice(i, { role: e.target.value })} />, true)}
              {field("Address", <input className={input} value={o.address} onChange={(e) => setOffice(i, { address: e.target.value })} />, true)}
              {field("Contact person", <input className={input} value={o.inCharge} onChange={(e) => setOffice(i, { inCharge: e.target.value })} />)}
              {field("Office hours", <input className={input} value={o.timing} placeholder="Mon–Fri: 10:00 AM – 4:00 PM" onChange={(e) => setOffice(i, { timing: e.target.value })} />)}
              {field("Phone", <input className={input} value={o.phone} onChange={(e) => setOffice(i, { phone: e.target.value })} />)}
              {field("Email", <input type="email" className={input} value={o.email} onChange={(e) => setOffice(i, { email: e.target.value })} />)}
              {field("Google Maps link (Get Directions)", <input className={input} value={o.mapUrl} placeholder="https://maps.google.com/…" onChange={(e) => setOffice(i, { mapUrl: e.target.value })} />, true)}
            </div>
          </div>
        ))}
      </fieldset>

      <fieldset disabled={!canEdit} className="space-y-3 pt-2 border-t border-slate-100">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">Key contact persons ({persons.length})</h4>
          <button type="button" onClick={() => setPersons((l) => [...l, blankPerson()])} className="text-xs font-bold text-[#f97316] flex items-center gap-1 cursor-pointer">
            <Plus className="w-3.5 h-3.5" /> Add person
          </button>
        </div>
        {persons.map((p, i) => (
          <div key={p.id} className="rounded-xl border border-slate-200 p-3 grid grid-cols-1 md:grid-cols-[1fr_1fr_1fr_1fr_auto] gap-2 items-end">
            {field("Name", <input className={input} value={p.name} onChange={(e) => setPerson(i, { name: e.target.value })} />)}
            {field("Title", <input className={input} value={p.title} onChange={(e) => setPerson(i, { title: e.target.value })} />)}
            {field("Phone", <input className={input} value={p.phone} onChange={(e) => setPerson(i, { phone: e.target.value })} />)}
            {field("Email", <input type="email" className={input} value={p.email} onChange={(e) => setPerson(i, { email: e.target.value })} />)}
            <div className="flex items-center gap-1.5 pb-1.5">
              <ColorPicker value={p.color} onChange={(c) => setPerson(i, { color: c })} />
              <button type="button" onClick={() => setPersons((l) => move(l, i, -1))} className="p-1 rounded hover:bg-slate-100 cursor-pointer" title="Move up"><ArrowUp className="w-3.5 h-3.5" /></button>
              <button type="button" onClick={() => setPersons((l) => l.filter((_, idx) => idx !== i))} className="p-1 rounded bg-rose-50 text-rose-600 hover:bg-rose-100 cursor-pointer" title="Remove"><Trash2 className="w-3.5 h-3.5" /></button>
            </div>
          </div>
        ))}
      </fieldset>
    </div>
  );
}
