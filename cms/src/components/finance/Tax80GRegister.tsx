import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, FileSpreadsheet, FileText, Loader2, Pencil, Search, Undo2, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../../context/AuthContext";
import { usePagedList } from "../../hooks/usePagedList";
import { financeApi, type Register80GFilters } from "../../services/financeApi";
import { saveBlob } from "../../services/saveBlob";
import Pagination from "../common/Pagination";
import PeriodFilter, { localDate, periodPresets, type Period } from "../common/PeriodFilter";

const rupees = (n: unknown) => `₹${Number(n || 0).toLocaleString("en-IN")}`;
const day = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const PAN = /^[A-Z]{3}[ABCFGHJLPT][A-Z](?!0000)[0-9]{4}[A-Z]$/;
const field = "px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 outline-none focus:border-[#f97316]";
const button = "inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer disabled:opacity-50";

/**
 * 80G donations with the state of each donor's certificate (Form 10BE). The same register is shown in the
 * applications hub and in Finance reports: both read and change the same donation records.
 */
export default function Tax80GRegister() {
  const { can } = useAuth();
  const canEdit = can("finance.receipt:edit");
  const canExport = can("finance.report:export");

  const [period, setPeriod] = useState<Period>(() => periodPresets()[3]); // current financial year
  const [certificate, setCertificate] = useState<"" | "issued" | "pending">("");
  const [pan, setPan] = useState<"" | "valid" | "missing">("");
  const [notAsked, setNotAsked] = useState(false);
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [issuing, setIssuing] = useState<string[] | null>(null);
  const [fixing, setFixing] = useState<any | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setSearch(typed.trim()), 350);
    return () => clearTimeout(t);
  }, [typed]);

  const filters: Register80GFilters = {
    from: period.from, to: period.to, search,
    certificate: notAsked ? "" : certificate,
    pan: notAsked ? "" : pan,
    notAsked,
  };
  const filterKey = JSON.stringify(filters);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await financeApi.getTax80GRegisterReport(JSON.parse(filterKey));
      setData(res.data);
    } catch (err: any) {
      setData(null);
      toast.error(err.message || "Could not load the 80G register");
    } finally {
      setLoading(false);
    }
  }, [filterKey]);

  useEffect(() => {
    setSelected(new Set());
    load();
  }, [load]);

  const records: any[] = data?.records ?? [];
  const paged = usePagedList(records, 25, filterKey);
  const selectable = records.filter((r) => r.panValid);
  const chosen = records.filter((r) => selected.has(r.id));

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const markPending = async (ids: string[]) => {
    if (!window.confirm(`Mark ${ids.length === 1 ? "this certificate" : `${ids.length} certificates`} as pending again? The saved number and date are removed.`)) return;
    try {
      const res = await financeApi.set80GCertificate({ ids, issued: false });
      toast.success(res.message);
      setSelected(new Set());
      load();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const download = async (format: "csv" | "pdf") => {
    setExporting(true);
    try {
      const blob = await financeApi.exportReport({ reportType: "80g-register", format, ...filters });
      const part = notAsked ? "80g-not-asked" : ["80g-register", certificate, pan && `pan-${pan}`].filter(Boolean).join("-");
      saveBlob(blob, `${part}-${period.from}-to-${period.to}.${format}`);
    } catch (err: any) {
      toast.error(err.message || "Could not download the file");
    } finally {
      setExporting(false);
    }
  };

  const summary = data?.summary;
  const cards = [
    { label: "80G donations", count: summary?.total, amount: summary?.totalRupees, active: !certificate && !pan, on: () => { setCertificate(""); setPan(""); } },
    { label: "Certificate issued", count: summary?.issued, amount: summary?.issuedRupees, active: certificate === "issued", on: () => { setCertificate("issued"); setPan(""); } },
    { label: "Certificate pending", count: summary?.pending, amount: summary?.pendingRupees, active: certificate === "pending", on: () => { setCertificate("pending"); setPan(""); } },
    { label: "PAN missing or not valid", count: summary?.missingPan, active: pan === "missing", on: () => { setCertificate(""); setPan("missing"); } },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative flex-1 min-w-48">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="Donor, PAN, receipt or certificate no."
            aria-label="Search the 80G register"
            className={`${field} w-full pl-8`}
          />
        </label>
        <select
          aria-label="Certificate status"
          value={notAsked ? "not-asked" : certificate}
          onChange={(e) => {
            setNotAsked(e.target.value === "not-asked");
            setCertificate(e.target.value === "issued" || e.target.value === "pending" ? e.target.value : "");
          }}
          className={field}
        >
          <option value="">Certificate: all</option>
          <option value="pending">Certificate: pending</option>
          <option value="issued">Certificate: issued</option>
          <option value="not-asked">Donors who did not ask for 80G</option>
        </select>
        {!notAsked && (
          <select aria-label="PAN" value={pan} onChange={(e) => setPan(e.target.value as typeof pan)} className={field}>
            <option value="">PAN: all</option>
            <option value="valid">PAN: valid</option>
            <option value="missing">PAN: missing or not valid</option>
          </select>
        )}
        <PeriodFilter value={period} onChange={setPeriod} size="md" align="left" />
        {canExport && (
          <>
            <button type="button" disabled={exporting || !records.length} onClick={() => download("csv")} className={`${button} bg-white border-slate-200 text-slate-700 hover:bg-slate-50`}>
              {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />} Excel (CSV)
            </button>
            <button type="button" disabled={exporting || !records.length} onClick={() => download("pdf")} className={`${button} bg-white border-slate-200 text-slate-700 hover:bg-slate-50`}>
              <FileText className="w-3.5 h-3.5 text-rose-600" /> PDF
            </button>
          </>
        )}
      </div>

      {notAsked ? (
        <p className="text-xs text-slate-600">
          These donors did not ask for 80G. If one sends a PAN later, add it here and the donation moves to the 80G register.
        </p>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {cards.map((c) => (
            <button
              key={c.label}
              type="button"
              onClick={c.on}
              aria-pressed={c.active}
              className={`p-3.5 rounded-xl border text-left transition cursor-pointer ${c.active ? "bg-orange-50 border-orange-300" : "bg-white border-slate-200 hover:border-slate-300"}`}
            >
              <span className="block text-[11px] font-semibold text-slate-500">{c.label}</span>
              <span className="block text-xl font-black text-slate-900 mt-0.5">{c.count ?? "—"}</span>
              {c.amount !== undefined && <span className="block text-[11px] text-slate-500">{rupees(c.amount)}</span>}
            </button>
          ))}
        </div>
      )}

      {canEdit && selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-[#071527] text-white text-xs">
          <span className="font-bold mr-auto">
            {selected.size} selected, {rupees(chosen.reduce((sum, r) => sum + r.amountRupees, 0))}
          </span>
          <button type="button" onClick={() => setIssuing([...selected])} className={`${button} bg-[#f97316] border-[#f97316] hover:bg-[#ea580c]`}>
            <CheckCircle2 className="w-3.5 h-3.5" /> Mark certificate issued
          </button>
          {chosen.some((r) => r.certificateStatus === "Issued") && (
            <button type="button" onClick={() => markPending(chosen.filter((r) => r.certificateStatus === "Issued").map((r) => r.id))} className={`${button} border-white/30 hover:bg-white/10`}>
              <Undo2 className="w-3.5 h-3.5" /> Back to pending
            </button>
          )}
          <button type="button" onClick={() => setSelected(new Set())} className={`${button} border-white/30 hover:bg-white/10`}>
            Clear
          </button>
        </div>
      )}

      {loading ? (
        <div className="p-14 text-center text-slate-500 text-xs">
          <Loader2 className="w-6 h-6 animate-spin text-orange-500 mx-auto mb-2" /> Loading the register...
        </div>
      ) : !records.length ? (
        <div className="p-14 rounded-2xl bg-white border border-slate-200 text-center text-slate-500 text-xs">No donations match this period and these filters.</div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-bold text-slate-600 border-b border-slate-200">
                <tr>
                  {canEdit && !notAsked && (
                    <th className="py-3 pl-4 w-8">
                      <input
                        type="checkbox"
                        aria-label={`Select all ${selectable.length} donations with a valid PAN`}
                        title={`Select all ${selectable.length} with a valid PAN`}
                        checked={selectable.length > 0 && selected.size === selectable.length}
                        onChange={(e) => setSelected(new Set(e.target.checked ? selectable.map((r) => r.id) : []))}
                      />
                    </th>
                  )}
                  <th className="py-3 px-4">Receipt</th>
                  <th className="py-3 px-4">Donor</th>
                  <th className="py-3 px-4">PAN</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Mode</th>
                  {!notAsked && <th className="py-3 px-4">80G certificate</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paged.pageItems.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/80 align-top">
                    {canEdit && !notAsked && (
                      <td className="py-3 pl-4">
                        <input
                          type="checkbox"
                          aria-label={`Select ${r.receiptNo}`}
                          title={r.panValid ? undefined : "Correct the PAN first"}
                          disabled={!r.panValid}
                          checked={selected.has(r.id)}
                          onChange={() => toggle(r.id)}
                        />
                      </td>
                    )}
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="block font-mono font-bold text-slate-800">{r.receiptNo}</span>
                      <span className="text-slate-500">{day(r.date)}</span>
                    </td>
                    <td className="py-3 px-4 min-w-44">
                      <span className="block font-bold text-slate-900">{r.donorName}</span>
                      <span className="block text-slate-500">{r.email}</span>
                      <span className="block text-slate-500">{r.address}</span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className={`font-mono font-bold ${r.panValid ? "text-slate-800" : "text-rose-700"}`}>{r.pan}</span>
                      {canEdit && (
                        <button type="button" onClick={() => setFixing(r)} className="mt-1 flex items-center gap-1 text-[11px] font-bold text-[#c2410c] hover:underline cursor-pointer">
                          <Pencil className="w-3 h-3" /> {r.pan === "PAN missing" ? "Add PAN" : "Correct PAN"}
                        </button>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 whitespace-nowrap">{rupees(r.amountRupees)}</td>
                    <td className="py-3 px-4 text-slate-600">{r.paymentMode}</td>
                    {!notAsked && (
                      <td className="py-3 px-4 whitespace-nowrap">
                        {r.certificateStatus === "Issued" ? (
                          <>
                            <span className="inline-block px-2 py-0.5 rounded-md font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">Issued</span>
                            <span className="block text-slate-500 mt-1">{day(r.certificateDate)}</span>
                            {r.certificateNumber && <span className="block font-mono text-slate-600">{r.certificateNumber}</span>}
                            {canEdit && (
                              <button type="button" onClick={() => markPending([r.id])} className="mt-1 text-[11px] font-bold text-slate-600 hover:underline cursor-pointer">
                                Back to pending
                              </button>
                            )}
                          </>
                        ) : (
                          <>
                            <span className="inline-block px-2 py-0.5 rounded-md font-bold bg-amber-50 text-amber-800 border border-amber-200">Pending</span>
                            {canEdit && r.panValid && (
                              <button type="button" onClick={() => setIssuing([r.id])} className="mt-1 block text-[11px] font-bold text-[#c2410c] hover:underline cursor-pointer">
                                Mark issued
                              </button>
                            )}
                          </>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={paged.page} pages={paged.pages} total={paged.total} limit={paged.limit} onPageChange={paged.setPage} className="px-4 pb-4" />
        </div>
      )}

      {issuing && (
        <IssueDialog
          ids={issuing}
          oneDonor={new Set(records.filter((r) => issuing.includes(r.id)).map((r) => r.pan)).size === 1}
          onClose={() => setIssuing(null)}
          onSaved={() => {
            setIssuing(null);
            setSelected(new Set());
            load();
          }}
        />
      )}
      {fixing && (
        <PanDialog
          record={fixing}
          onClose={() => setFixing(null)}
          onSaved={() => {
            setFixing(null);
            load();
          }}
        />
      )}
    </div>
  );
}

function Dialog({ title, onClose, onSubmit, saving, action, children }: {
  title: string; onClose: () => void; onSubmit: () => void; saving: boolean; action: string; children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" role="dialog" aria-modal="true" aria-label={title}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-5 space-y-4 text-xs"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-[#071527]">{title}</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={`${button} border-slate-200 text-slate-600 hover:bg-slate-50`}>Cancel</button>
          <button type="submit" disabled={saving} className={`${button} bg-[#f97316] border-[#f97316] hover:bg-[#ea580c] text-white`}>
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />} {action}
          </button>
        </div>
      </form>
    </div>
  );
}

function IssueDialog({ ids, oneDonor, onClose, onSaved }: { ids: string[]; oneDonor: boolean; onClose: () => void; onSaved: () => void }) {
  const [number, setNumber] = useState("");
  const [issuedOn, setIssuedOn] = useState(() => localDate(new Date()));
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      const res = await financeApi.set80GCertificate({ ids, issued: true, number: oneDonor ? number.trim() : "", issuedOn });
      toast.success(res.message);
      onSaved();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Dialog title={ids.length === 1 ? "Mark certificate as issued" : `Mark ${ids.length} donations as issued`} onClose={onClose} onSubmit={save} saving={saving} action="Mark issued">
      <label className="block font-bold text-slate-700">
        Issued on
        <input type="date" required max={localDate(new Date())} value={issuedOn} onChange={(e) => setIssuedOn(e.target.value)} className={`${field} w-full mt-1`} />
      </label>
      {oneDonor ? (
        <label className="block font-bold text-slate-700">
          Certificate number (optional)
          <input value={number} maxLength={60} onChange={(e) => setNumber(e.target.value)} placeholder="Number on Form 10BE" className={`${field} w-full mt-1`} />
        </label>
      ) : (
        <p className="text-slate-600">These donations belong to more than one donor, so no certificate number is saved. To save numbers, mark one donor at a time.</p>
      )}
      <p className="text-slate-500">This only records the status here. It does not send the certificate to the donor.</p>
    </Dialog>
  );
}

function PanDialog({ record, onClose, onSaved }: { record: any; onClose: () => void; onSaved: () => void }) {
  const [value, setValue] = useState(record.panValid && !record.pan.includes("*") ? record.pan : "");
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (!PAN.test(value)) {
      toast.error("This PAN is not valid. It should look like ABCPV1234F.");
      return;
    }
    setSaving(true);
    try {
      const res = await financeApi.correct80GPan(record.id, value);
      toast.success(res.message);
      onSaved();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Dialog title={`PAN of ${record.donorName}`} onClose={onClose} onSubmit={save} saving={saving} action="Save PAN">
      <p className="text-slate-600">
        Receipt {record.receiptNo}, {rupees(record.amountRupees)}. Now on record: <span className="font-mono font-bold">{record.pan}</span>
      </p>
      <label className="block font-bold text-slate-700">
        Correct PAN
        <input
          autoFocus
          value={value}
          maxLength={10}
          onChange={(e) => setValue(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
          placeholder="ABCPV1234F"
          className={`${field} w-full mt-1 font-mono tracking-wider`}
        />
      </label>
      {record.certificateStatus === "Issued" && (
        <p className="text-amber-800">The certificate already issued shows the old PAN, so its status goes back to pending.</p>
      )}
    </Dialog>
  );
}
