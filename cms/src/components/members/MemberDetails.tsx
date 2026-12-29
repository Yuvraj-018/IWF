import { useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";
import { api } from "../../services/api";
import EnglishTranslation from "../common/EnglishTranslation";
import { useAuth } from "../../context/AuthContext";
import { AnswerList, FileLinks, answerLabel, answerRows, staffFileLink } from "../common/FormAnswers";

/** What the website shows of a person, by their own choice. */
export const VISIBILITY: Record<string, { label: string; cls: string; dot: string }> = {
  public: { label: "Name on website", cls: "bg-blue-50 text-blue-700 border-blue-200", dot: "bg-blue-500" },
  anonymous: { label: "Shown as Anonymous", cls: "bg-amber-50 text-amber-800 border-amber-200", dot: "bg-amber-500" },
  private: { label: "Not on website", cls: "bg-slate-100 text-slate-600 border-slate-200", dot: "bg-slate-400" },
};
export const visibilityOf = (m: any) => VISIBILITY[m.consentDisplay] || VISIBILITY[m.isPublicConsent === false ? "private" : "public"];

const day = (d?: string) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : "");

/** Everything a member gave on the membership form and in My Account. */
export default function MemberDetails({ memberNo, onClose }: { memberNo: string; onClose: () => void }) {
  const { can } = useAuth();
  const [member, setMember] = useState<any>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    api
      .getMemberDetails(memberNo)
      .then((res: any) => alive && (res?.success ? setMember(res.data) : setError(res?.message || "Could not load this member")))
      .catch((err: any) => alive && setError(err?.message || "Could not load this member"));
    return () => {
      alive = false;
    };
  }, [memberNo]);

  useEffect(() => {
    const close = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);

  const section = (title: string, rows: Array<[string, any]>) => {
    const filled = rows.filter(([, v]) => v);
    return filled.length ? (
      <section className="space-y-3">
        <h4 className="text-xs font-bold text-[#071527] border-b border-slate-100 pb-1.5">{title}</h4>
        <AnswerList rows={filled} />
      </section>
    ) : null;
  };

  const m = member || {};
  const files = Object.entries((m.metadata?.documents || {}) as Record<string, any>).map(([key, d]) => ({
    label: answerLabel(key),
    name: d?.name,
    url: d?.url,
  }));
  const payment = m.lastPayment;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex justify-end" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Member ${memberNo}`}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl bg-white h-full shadow-2xl overflow-y-auto p-6 space-y-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {m.photoUrl ? (
              <a href={staffFileLink(m.photoUrl)} target="_blank" rel="noopener noreferrer" title="Open the photo">
                <img src={staffFileLink(m.photoUrl)} alt={m.name} className="w-16 h-16 rounded-2xl object-cover border border-slate-200" />
              </a>
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-slate-100 flex items-center justify-center text-xl font-bold text-slate-400 shrink-0">
                {(m.name || "?").charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <h3 className="text-base font-extrabold text-[#071527] break-words">{m.name || memberNo}</h3>
              <p className="text-xs text-slate-500 font-mono">{memberNo}</p>
              {member && (
                <span className={`inline-block mt-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${visibilityOf(m).cls}`}>
                  {visibilityOf(m).label}
                </span>
              )}
            </div>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && <p className="text-sm text-rose-600">{error}</p>}
        {!member && !error && (
          <p className="flex items-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading…
          </p>
        )}
        {member && (
          <>
            {section("Contact", [
              ["Mobile", [m.countryCode, m.phone].filter(Boolean).join(" ")],
              ["Email", m.email],
              ["Address", m.address],
              ["District, state", [m.district, m.state].filter(Boolean).join(", ")],
              ["PIN code", m.pincode],
              ["Father's name", m.fatherName],
            ])}
            {section("Membership", [
              ["Type", m.category],
              ["Status", m.status],
              ["Member since", day(m.validFrom)],
              ["Valid till", day(m.validTill)],
              ["Last payment", payment ? `₹${payment.amount} · ${payment.type} · ${day(payment.paidAt)}` : ""],
              ["Payment reference", m.transactionId],
              ["Receipt", m.receiptNo],
              ["Certificate", m.certificateNo],
              // A name changed in My Account is printed on the card only from the next renewal.
              ["Name on card and certificate", m.cardName && m.cardName !== m.name ? m.cardName : ""],
            ])}
            {section("Form answers", answerRows(m.metadata))}
            {m._id && <EnglishTranslation kind="member" id={m._id} language={m.metadata?.preferredLanguage} typed={m.metadata?.typed} saved={m.englishTranslation} canEdit={can("membership.member:edit")} />}
            {files.length > 0 && (
              <section className="space-y-3">
                <h4 className="text-xs font-bold text-[#071527] border-b border-slate-100 pb-1.5">Files</h4>
                <FileLinks files={files} />
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
