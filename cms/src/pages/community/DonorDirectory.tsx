import { useEffect, useState } from "react";
import { HeartHandshake, Search, Loader2, Users, Repeat, IndianRupee, Globe, FileCheck2 } from "lucide-react";
import { toast } from "sonner";
import { financeApi } from "../../services/financeApi";
import Pagination from "../../components/common/Pagination";

type DonorRows = Awaited<ReturnType<typeof financeApi.getDonors>>;

const inr = (n: number) => `₹${Math.round(n || 0).toLocaleString("en-IN")}`;
const day = (d?: string) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—");

/**
 * Donor directory: one row per donor (grouped from approved donations), not per donation.
 * Contact details are masked by the server unless the viewer has finance access.
 */
export default function DonorDirectory() {
  const [rows, setRows] = useState<DonorRows | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<"total" | "recent">("total");
  const [publicOnly, setPublicOnly] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    financeApi
      .getDonors({ page, search: search || undefined, sort, consent: publicOnly ? "public" : undefined })
      .then((res) => alive && setRows(res))
      .catch((err) => toast.error(err.message || "Could not load donors"))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [page, search, sort, publicOnly]);

  const summary = rows?.summary;
  const cards = [
    { label: "Donors", value: summary ? summary.donors.toLocaleString("en-IN") : "—", icon: Users, tone: "bg-orange-50 text-orange-600" },
    { label: "Repeat donors", value: summary ? summary.repeatDonors.toLocaleString("en-IN") : "—", icon: Repeat, tone: "bg-blue-50 text-blue-600" },
    { label: "Total given", value: summary ? inr(summary.totalAmount) : "—", icon: IndianRupee, tone: "bg-emerald-50 text-emerald-600" },
  ];

  return (
    <div className="space-y-5 max-w-7xl mx-auto pb-12 font-sans">
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-orange-50 border border-orange-200 flex items-center justify-center text-[#f97316]">
            <HeartHandshake className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-black text-[#071527]">Donor Directory</h1>
            <p className="text-xs text-slate-500">One row per donor, built from approved donations. Only donors who agreed are shown on the website.</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {cards.map((c) => (
          <div key={c.label} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex items-center justify-between">
            <div>
              <p className="text-xs font-bold text-slate-500">{c.label}</p>
              <p className="text-2xl font-black text-[#071527] mt-1">{c.value}</p>
            </div>
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${c.tone}`}>
              <c.icon className="w-4 h-4" />
            </div>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-col sm:flex-row gap-3 items-center justify-between">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setSearch(searchInput.trim());
          }}
          className="relative w-full sm:w-80"
        >
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search name, email or city…"
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-[#f97316]"
          />
        </form>
        <div className="flex items-center gap-3 text-xs">
          <label className="flex items-center gap-1.5 font-semibold text-slate-600">
            <input
              type="checkbox"
              checked={publicOnly}
              onChange={(e) => {
                setPage(1);
                setPublicOnly(e.target.checked);
              }}
            />
            Consented to public listing
          </label>
          <select
            value={sort}
            onChange={(e) => {
              setPage(1);
              setSort(e.target.value as "total" | "recent");
            }}
            className="px-3 py-2 rounded-xl border border-slate-200 font-bold text-slate-700 bg-white cursor-pointer"
          >
            <option value="total">Highest total</option>
            <option value="recent">Most recent</option>
          </select>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="py-16 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-[#f97316]" />
          </div>
        ) : !rows || rows.data.length === 0 ? (
          <p className="py-16 text-center text-xs text-slate-400">No donors found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                  <th className="px-4 py-3">Donor</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Location</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3 text-right">Gifts</th>
                  <th className="px-4 py-3">Last gift</th>
                  <th className="px-4 py-3">Flags</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.data.map((d) => (
                  <tr key={d.key} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <span className="font-bold text-[#071527] block">{d.donorName || "—"}</span>
                      <span className="text-[11px] text-slate-500">{d.donorType || "Individual"} · since {day(d.firstDonationAt)}</span>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      <span className="block">{d.email}</span>
                      <span className="text-[11px] text-slate-400">{d.phone}</span>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{[d.city, d.state].filter(Boolean).join(", ") || "—"}</td>
                    <td className="px-4 py-3 text-right font-bold text-emerald-700">{inr(d.totalAmount)}</td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-700">{d.donations}</td>
                    <td className="px-4 py-3 text-slate-600">{day(d.lastDonationAt)}</td>
                    <td className="px-4 py-3">
                      <div className="flex gap-1.5">
                        {d.publicConsent && (
                          <span title="Agreed to public listing" className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                            <Globe className="w-3 h-3" /> Public
                          </span>
                        )}
                        {d.hasPan && (
                          <span title="PAN on file (80G)" className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-bold">
                            <FileCheck2 className="w-3 h-3" /> 80G
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pagination
              page={rows.pagination.page}
              pages={rows.pagination.pages}
              total={rows.pagination.total}
              limit={rows.pagination.limit}
              onPageChange={setPage}
              className="px-4 pb-4"
            />
          </div>
        )}
      </div>
    </div>
  );
}
