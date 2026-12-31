import { useState } from "react";
import { Languages, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../services/api";
import { languageName } from "../../config/languages";
import { AnswerList, answerLabel } from "./FormAnswers";

export interface SavedTranslation {
  text: string;
  by?: string;
  at?: string;
}

/**
 * For a form filled in another language. The answers are saved in English, made by Google; here are the person's
 * own words to compare, and staff's corrected English if Google got it wrong. Shows nothing for a form in English.
 */
export default function EnglishTranslation({
  kind,
  id,
  language,
  saved,
  typed,
  canEdit,
  name,
  onNamed,
}: {
  kind: "application" | "contact" | "member" | "donation";
  id: string;
  language?: string;
  saved?: SavedTranslation;
  /** What the person wrote, by question. */
  typed?: Record<string, string>;
  canEdit: boolean;
  /** The saved name, when staff can put it right here. */
  name?: string;
  onNamed?: (name: string) => void;
}) {
  const [value, setValue] = useState(saved);
  const [draft, setDraft] = useState<string | null>(null);
  const [newName, setNewName] = useState(name || "");
  const [busy, setBusy] = useState(false);
  const own = Object.entries(typed || {});
  if ((!language || language === "en") && !value && !own.length) return null;

  const save = async () => {
    setBusy(true);
    try {
      const res = await api.saveEnglishTranslation(kind, id, draft || "", onNamed && newName.trim() !== name ? newName.trim() : undefined);
      if (onNamed && newName.trim()) onNamed(newName.trim());
      setValue(res.data || undefined);
      setDraft(null);
      toast.success(res.message);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-3 rounded-xl bg-sky-50/60 border border-sky-200 text-xs text-slate-700 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-semibold text-sky-800">
          <Languages className="w-3.5 h-3.5" /> Form filled in {languageName(language)}
          {own.length > 0 && <span className="font-normal text-slate-600">· answers put into English by Google</span>}
        </span>
        {canEdit && draft === null && (
          <button type="button" onClick={() => (setNewName(name || ""), setDraft(value?.text || ""))} className="font-bold text-[#c2410c] hover:underline cursor-pointer">
            {value ? "Edit the checked English" : own.length ? "Correct the English" : "Add English translation"}
          </button>
        )}
      </div>
      {own.length > 0 && (
        <details>
          <summary className="cursor-pointer font-semibold text-slate-600">In their own words ({own.length})</summary>
          <div className="mt-2">
            <AnswerList rows={own.map(([key, words]) => [answerLabel(key), <span dir="auto">{words}</span>])} />
          </div>
        </details>
      )}
      {draft !== null ? (
        <>
          {onNamed && (
            <label className="block font-semibold">
              Name
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                maxLength={120}
                className="mt-1 w-full px-2.5 py-2 bg-white border border-slate-200 rounded-lg outline-none font-normal focus:border-[#f97316]"
              />
            </label>
          )}
          <textarea
            aria-label="English translation"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={3}
            maxLength={10000}
            placeholder="What the person wrote, in English. Their own words are kept as they are."
            className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-lg outline-none focus:border-[#f97316]"
          />
          <div className="flex gap-2">
            <button type="button" onClick={save} disabled={busy} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#071527] text-white font-bold cursor-pointer disabled:opacity-50">
              {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Save
            </button>
            <button type="button" onClick={() => setDraft(null)} className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-bold cursor-pointer">
              Cancel
            </button>
          </div>
        </>
      ) : (
        value && (
          <div>
            <p className="whitespace-pre-line break-words">{value.text}</p>
            <p className="mt-1 text-[11px] text-slate-500">
              English translation{value.by ? ` checked by ${value.by}` : ""}
              {value.at ? ` on ${new Date(value.at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : ""}
            </p>
          </div>
        )
      )}
    </div>
  );
}
