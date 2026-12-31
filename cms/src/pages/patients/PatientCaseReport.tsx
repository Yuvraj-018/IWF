import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, FileText, Loader2, Printer, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { evidenceHref } from "../../components/finance/FinanceFields";
import { esc, facts, onDay, printReport, rs, table } from "../../utils/printReport";
import { DOCUMENT_TYPES } from "./PatientCaseDetails";

const STATE_STYLE: Record<string, string> = {
  "Raising funds": "bg-orange-50 text-orange-800 border-orange-200",
  "Goal met": "bg-emerald-50 text-emerald-800 border-emerald-200",
  "Waiting to close": "bg-amber-50 text-amber-900 border-amber-300",
  Closed: "bg-slate-800 text-white border-slate-800",
  Removed: "bg-slate-100 text-slate-600 border-slate-300",
};
export function CaseState({ state }: { state: string }) {
  return <span className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-bold whitespace-nowrap ${STATE_STYLE[state] || STATE_STYLE.Removed}`}>{state}</span>;
}

const docType = (t: string) => DOCUMENT_TYPES.find((d) => d.value === t)?.label || "Document";
const STEP: Record<string, string> = { done: "Done", current: "Now", upcoming: "Upcoming" };
const box = "w-full p-2.5 bg-white border border-slate-200 rounded-xl text-slate-900 text-xs outline-none focus:border-orange-500";
const btn = "inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50";

function printCase(r: any) {
  const { patient: p, money, donations, bills, outcomes } = r;
  const c = p.closing;
  const body = [
    facts([
      ["Case reference", p.verificationId], ["Status", p.state], ["Age and gender", `${p.age}, ${p.gender}`], ["Illness", p.disease],
      ["Hospital", p.hospital], ["Ward", p.ward], ["Admitted on", onDay(p.admissionDate)], ["Condition", p.condition],
      ["Verified by", p.verifiedBy], ["Verified on", onDay(p.verificationDate)], ["Registered on", onDay(p.createdAt)], ["Money needed", rs(p.neededAmount)],
    ]),
    p.diagnosis ? `<h2>Diagnosis</h2><p>${esc(p.diagnosis)}</p>` : "",
    `<h2>Accounts</h2>${table(["Donations received", "Paid for treatment", "Bills not paid yet", "Balance"], [[rs(money.receivedRupees), rs(money.paidRupees), rs(money.unpaidRupees), rs(money.balanceRupees)]])}`,
    c && ["approved", "requested"].includes(c.status)
      ? `<h2>${c.status === "approved" ? "Closing" : "Closing (waiting for approval)"}</h2>${facts([
          ["Ended on", onDay(c.closedOn)], ["Outcome", outcomes[c.outcome]], ["Asked by", `${c.requestedBy}, ${onDay(c.requestedAt)}`],
          ["Approved by", c.status === "approved" ? `${c.reviewedBy}, ${onDay(c.reviewedAt)}` : ""],
        ])}<p>${esc(c.summary)}</p>${c.balanceNote ? `<p><b>Balance:</b> ${esc(c.balanceNote)}</p>` : ""}`
      : "",
    `<h2>Progress</h2>${table(["Date", "Step", "Details", "Status"], (p.updates || []).map((u: any) => [onDay(u.date), u.title, u.text, STEP[u.status] || "Done"]))}`,
    `<h2>Donations</h2>${table(["Date", "Receipt", "Donor", "Paid by", "Amount"], donations.map((d: any) => [onDay(d.date), d.receiptNo, d.donor || "–", d.mode, rs(d.amountRupees)]), [4])}`,
    `<h2>Bills</h2>${table(["Bill date", "Voucher", "Paid to", "For", "Status", "Amount"], bills.map((b: any) => [onDay(b.date), b.expenseNo, b.payee, b.description, b.paidOn ? `Paid ${onDay(b.paidOn)}` : b.state, rs(b.amountRupees)]), [5])}`,
    `<h2>Documents on file</h2>${table(["Document", "Kind", "Checked"], [...(p.documents || []), ...(p.removedDocuments || [])].map((d: any) => [d.label, docType(d.type), d.verified === false ? "No" : "Yes"]))}`,
  ].join("");
  if (!printReport(`Patient case report: ${p.name}`, `Printed on ${onDay(new Date())}`, body)) toast.error("Allow pop-ups for the CMS to open the report.");
}

function Files({ docs, removed }: { docs: any[]; removed?: boolean }) {
  return (
    <>
      {docs.map((d, i) => (
        <li key={i} className="flex items-center justify-between gap-3 py-2 text-xs">
          <span className="min-w-0">
            <span className="font-semibold text-slate-800 break-words">{d.label || docType(d.type)}</span>
            <span className="block text-[11px] text-slate-500">
              {docType(d.type)}
              {removed ? ` · taken off the case ${onDay(d.removedAt)}` : d.public ? " · shown on the website" : ""}
            </span>
          </span>
          {d.fileUrl ? (
            <a href={evidenceHref(d.fileUrl)} target="_blank" rel="noopener noreferrer" className="shrink-0 inline-flex items-center gap-1 font-bold text-blue-700 hover:underline">
              <ExternalLink className="w-3.5 h-3.5" /> Open
            </a>
          ) : (
            <span className="shrink-0 text-[11px] text-slate-500">{d.hasFile ? "Private file" : "No file"}</span>
          )}
        </li>
      ))}
    </>
  );
}

/** One case from start to end, whatever its status: progress, accounts, documents and closing, with the next step to take. */
export default function PatientCaseReport({ slug, onClose, onChanged }: { slug: string; onClose: () => void; onChanged: () => void }) {
  const { can, user } = useAuth();
  const [report, setReport] = useState<any>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [closing, setClosing] = useState(false);
  const [form, setForm] = useState({ outcome: "", closedOn: new Date().toLocaleDateString("en-CA"), summary: "", balanceNote: "", publicReport: false });

  const load = useCallback(async () => {
    const res = await api.getPatientRecord(slug).catch(() => null);
    if (res?.success) setReport(res.data);
    else setError(res?.message || "The case could not be opened");
  }, [slug]);
  useEffect(() => {
    load();
  }, [load]);

  const step = async (name: string, body: Record<string, unknown> = {}) => {
    setBusy(true);
    const res = await api.patientStep(slug, name, body).catch((e: any) => ({ success: false, message: e.message }));
    setBusy(false);
    if (!res?.success) return void toast.error(res?.message || "This could not be saved");
    toast.success(res.message);
    setClosing(false);
    onChanged();
    load();
  };
  const ask = (name: string, question: string, key: string, more: Record<string, unknown> = {}) => {
    const text = window.prompt(question)?.trim();
    if (text) step(name, { ...more, [key]: text });
  };

  const p = report?.patient;
  const money = report?.money;
  const c = p?.closing;
  const mine = c?.status === "requested" && [user?.email, user?.name].some((x) => x && x.toLowerCase() === c.requestedBy?.toLowerCase());
  const open = p && ["Raising funds", "Goal met"].includes(p.state);
  const heading = "text-xs font-extrabold text-[#071527]";
  const history = [...(p?.pastClosings || [])].reverse();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/70 overflow-y-auto" role="dialog" aria-modal="true" aria-label="Patient case report">
      <div className="bg-white rounded-3xl max-w-3xl w-full shadow-2xl my-auto max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden">
        <div className="flex items-start justify-between gap-3 p-5 border-b border-slate-200">
          <div className="min-w-0">
            <h3 className="text-base font-extrabold text-[#071527] flex flex-wrap items-center gap-2">
              {p ? p.name : "Patient case"} {p && <CaseState state={p.state} />}
            </h3>
            {p && <p className="text-xs text-slate-500 mt-0.5">{p.verificationId} · {p.disease} · {p.hospital}</p>}
          </div>
          <button onClick={onClose} aria-label="Close window" className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-5 overflow-y-auto space-y-6 text-xs">
          {error && <p className="text-rose-700">{error}</p>}
          {!report && !error && <p className="flex items-center gap-2 text-slate-500"><Loader2 className="w-4 h-4 animate-spin" /> Opening the case…</p>}
          {report && (
            <>
              {p.archivedAt && (
                <p className="p-3 rounded-xl bg-slate-100 text-slate-700">
                  Removed from the website on {onDay(p.archivedAt)} by {p.archivedBy}.{p.archiveReason ? ` Reason: ${p.archiveReason}.` : ""} The record is kept here.
                </p>
              )}

              {c && (c.status === "requested" || c.status === "approved" || c.status === "returned") && (
                <section className={`rounded-2xl border p-4 space-y-2 ${c.status === "requested" ? "bg-amber-50 border-amber-200" : c.status === "returned" ? "bg-rose-50 border-rose-200" : "bg-slate-50 border-slate-200"}`}>
                  <h4 className={heading}>{c.status === "requested" ? "Waiting for approval to close" : c.status === "returned" ? "Closing sent back for correction" : "Closing report"}</h4>
                  {c.status === "returned" && <p className="font-semibold text-rose-800">To correct: {c.comments}</p>}
                  <p className="text-slate-700"><b>{report.outcomes[c.outcome]}</b>, {onDay(c.closedOn)}</p>
                  <p className="text-slate-700 whitespace-pre-line">{c.summary}</p>
                  {c.balanceNote && <p className="text-slate-700"><b>Balance:</b> {c.balanceNote}</p>}
                  <p className="text-slate-500">
                    Asked by {c.requestedBy} on {onDay(c.requestedAt)}
                    {c.reviewedBy ? ` · ${c.status === "approved" ? "Approved" : "Sent back"} by ${c.reviewedBy} on ${onDay(c.reviewedAt)}` : ""}
                    {c.publicReport ? " · Page stays on the website with this summary" : " · Page is taken off the website"}
                  </p>
                </section>
              )}

              <section>
                <h4 className={heading}>Accounts</h4>
                <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-2">
                  {([["Donations received", money.receivedRupees], ["Paid for treatment", money.paidRupees], ["Bills not paid yet", money.unpaidRupees], ["Balance", money.balanceRupees]] as const).map(([k, v]) => (
                    <div key={k} className="rounded-xl border border-slate-200 p-3">
                      <dt className="text-[11px] text-slate-500">{k}</dt>
                      <dd className="text-sm font-black text-slate-900 mt-0.5">{rs(v)}</dd>
                    </div>
                  ))}
                </dl>
                <p className="text-[11px] text-slate-500 mt-2">
                  Needed {rs(p.neededAmount)}. The website shows {rs(p.raisedAmount)} raised.
                  {Math.abs((p.raisedAmount || 0) - money.receivedRupees) >= 1 && " This differs from the donations recorded for this patient in finance."}
                </p>
              </section>

              <section>
                <h4 className={heading}>Progress</h4>
                {p.updates?.length ? (
                  <ol className="mt-2 divide-y divide-slate-100">
                    {p.updates.map((u: any, i: number) => (
                      <li key={i} className="py-2 grid grid-cols-[5.5rem_1fr_auto] gap-3">
                        <span className="text-slate-500">{onDay(u.date)}</span>
                        <span><b className="text-slate-800">{u.title}</b>{u.text && <span className="block text-slate-600">{u.text}</span>}</span>
                        <span className={u.status === "current" ? "font-bold text-orange-700" : u.status === "upcoming" ? "text-slate-400" : "text-emerald-700"}>{STEP[u.status] || "Done"}</span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="text-slate-500 mt-1">No progress written yet. Add it with Edit.</p>
                )}
              </section>

              <section>
                <h4 className={heading}>Documents</h4>
                {p.documents?.length || p.removedDocuments?.length ? (
                  <ul className="divide-y divide-slate-100 mt-1">
                    <Files docs={p.documents || []} />
                    <Files docs={p.removedDocuments || []} removed />
                  </ul>
                ) : (
                  <p className="text-slate-500 mt-1">No documents on this case.</p>
                )}
              </section>

              <section className="grid gap-5">
                {([
                  ["Donations", report.donations.map((d: any) => [onDay(d.date), d.receiptNo, d.donor || d.mode, rs(d.amountRupees)]), "No donation is recorded for this patient."],
                  ["Bills", report.bills.map((b: any) => [onDay(b.date), b.expenseNo, `${b.payee || ""}: ${b.description} (${b.state})`, rs(b.amountRupees)]), "No bill is entered for this patient. Choose the patient when adding a bill in Expenses."],
                ] as Array<[string, string[][], string]>).map(([title, rows, none]) => (
                  <div key={title}>
                    <h4 className={heading}>{title}</h4>
                    {rows.length ? (
                      <div className="overflow-x-auto mt-1">
                        <table className="w-full">
                          <tbody className="divide-y divide-slate-100">
                            {rows.map((r, i) => (
                              <tr key={i}>{r.map((x, j) => <td key={j} className={`py-1.5 pr-3 align-top ${j === 3 ? "text-right font-bold whitespace-nowrap" : j === 0 ? "whitespace-nowrap text-slate-500" : "text-slate-700"}`}>{x}</td>)}</tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p className="text-slate-500 mt-1">{none}</p>
                    )}
                  </div>
                ))}
              </section>

              {history.length > 0 && (
                <section>
                  <h4 className={heading}>Earlier closing requests</h4>
                  <ul className="mt-1 space-y-2">
                    {history.map((h: any, i: number) => (
                      <li key={i} className="text-slate-600">
                        <b>{h.status === "reopened" ? "Closed, then opened again" : h.status === "returned" ? "Sent back" : "Taken back"}</b>: {report.outcomes[h.outcome]}, {onDay(h.closedOn)}. {h.summary}
                        {h.comments && <span className="block text-slate-500">Note: {h.comments} ({h.reopenedBy || h.reviewedBy})</span>}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {closing && (
                <form
                  className="rounded-2xl border border-orange-200 bg-orange-50/40 p-4 space-y-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    step("close", form);
                  }}
                >
                  <h4 className={heading}>Close this case</h4>
                  <p className="text-slate-600">Another person has to approve it. After that no donation is taken for this patient. The record stays here.</p>
                  {money.unpaidBills > 0 && <p className="font-semibold text-rose-700">{rs(money.unpaidRupees)} of bills are not paid yet. Pay or cancel them in Expenses first.</p>}
                  <div className="grid sm:grid-cols-2 gap-3">
                    <label className="block">
                      <span className="font-bold text-slate-700">What happened *</span>
                      <select required value={form.outcome} onChange={(e) => setForm({ ...form, outcome: e.target.value })} className={`${box} mt-1`}>
                        <option value="">Choose…</option>
                        {Object.entries(report.outcomes).map(([k, v]) => <option key={k} value={k}>{String(v)}</option>)}
                      </select>
                    </label>
                    <label className="block">
                      <span className="font-bold text-slate-700">Ended on *</span>
                      <input type="date" required value={form.closedOn} onChange={(e) => setForm({ ...form, closedOn: e.target.value })} className={`${box} mt-1`} />
                    </label>
                  </div>
                  <label className="block">
                    <span className="font-bold text-slate-700">Closing summary *</span>
                    <textarea required rows={3} value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} placeholder="How the treatment ended and how the patient is now" className={`${box} mt-1`} />
                  </label>
                  {money.balanceRupees !== 0 && (
                    <label className="block">
                      <span className="font-bold text-slate-700">
                        {money.balanceRupees > 0 ? `${rs(money.balanceRupees)} is left over. What will it be used for? *` : `${rs(-money.balanceRupees)} more was paid than received. Where did it come from? *`}
                      </span>
                      <input required value={form.balanceNote} onChange={(e) => setForm({ ...form, balanceNote: e.target.value })} className={`${box} mt-1`} />
                    </label>
                  )}
                  <label className="flex items-start gap-2 text-slate-700 cursor-pointer">
                    <input type="checkbox" checked={form.publicReport} onChange={(e) => setForm({ ...form, publicReport: e.target.checked })} className="mt-0.5" />
                    <span>Keep the page on the website with this summary and the accounts. Without this the page is taken off. Tick it only if the family agrees.</span>
                  </label>
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setClosing(false)} className={`${btn} bg-slate-100 text-slate-700`}>Not now</button>
                    <button disabled={busy || money.unpaidBills > 0} className={`${btn} bg-orange-600 text-white`}>Send for approval</button>
                  </div>
                </form>
              )}
            </>
          )}
        </div>

        {report && !closing && (
          <div className="flex flex-wrap justify-end gap-2 p-4 border-t border-slate-200 bg-slate-50">
            <button onClick={() => printCase(report)} className={`${btn} bg-white border border-slate-300 text-slate-700`}><Printer className="w-3.5 h-3.5" /> Print or save as PDF</button>
            {p.archivedAt && can("cms.patient:delete") && (
              <button disabled={busy} onClick={() => step("restore")} className={`${btn} bg-[#071527] text-white`}><RotateCcw className="w-3.5 h-3.5" /> Bring back</button>
            )}
            {open && can("cms.patient:edit") && (
              <button onClick={() => { if (c?.status === "returned") setForm({ outcome: c.outcome, closedOn: c.closedOn, summary: c.summary, balanceNote: c.balanceNote || "", publicReport: !!c.publicReport }); setClosing(true); }} className={`${btn} bg-orange-600 text-white`}>
                <FileText className="w-3.5 h-3.5" /> {c?.status === "returned" ? "Correct and send again" : "Close case"}
              </button>
            )}
            {p.state === "Waiting to close" && (
              <>
                {can("cms.patient:edit") && <button disabled={busy} onClick={() => step("close/withdraw")} className={`${btn} bg-white border border-slate-300 text-slate-700`}>Take request back</button>}
                {can("cms.patient:publish") &&
                  (mine ? (
                    <p className="self-center text-[11px] text-slate-600">You asked for this, so another person has to approve it.</p>
                  ) : (
                    <>
                      <button disabled={busy} onClick={() => ask("close/review", "What has to be corrected?", "comments", { action: "return" })} className={`${btn} bg-rose-50 text-rose-700`}>Send back</button>
                      <button disabled={busy} onClick={() => step("close/review", { action: "approve" })} className={`${btn} bg-emerald-600 text-white`}><CheckCircle2 className="w-3.5 h-3.5" /> Approve and close</button>
                    </>
                  ))}
              </>
            )}
            {p.state === "Closed" && can("cms.patient:publish") && (
              <button disabled={busy} onClick={() => ask("reopen", "Why is this case opened again?", "reason")} className={`${btn} bg-white border border-slate-300 text-slate-700`}><RotateCcw className="w-3.5 h-3.5" /> Open again</button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
