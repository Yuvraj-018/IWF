import type { ReactNode } from "react";
import { inr } from "./FinanceFields";

type Column = { head: string; cell: (row: any) => ReactNode; right?: boolean; strong?: boolean };

const BUDGET_STATUS: Record<string, [string, string]> = {
  within_budget: ["Within budget", "text-emerald-700"],
  near_limit: ["Near the limit", "text-amber-700"],
  over_budget: ["Over budget", "text-rose-700"],
  no_budget: ["Budget not set", "text-slate-500"],
};

const month = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString("en-IN", { month: "short", year: "numeric" });
const signed = (n: number) => <span className={n < 0 ? "text-rose-700" : undefined}>{inr(n)}</span>;

function Table({ title, rows, columns }: { title?: string; rows: any[]; columns: Column[] }) {
  return (
    <section>
      {title && <h3 className="text-sm font-bold text-slate-900 mb-2">{title}</h3>}
      <div className="overflow-x-auto border border-slate-200 rounded-xl">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-[11px] text-slate-600 border-b border-slate-200">
            <tr>
              {columns.map((c) => (
                <th key={c.head} className={`py-2.5 px-4 font-bold ${c.right ? "text-right" : ""}`}>
                  {c.head}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length ? (
              rows.map((r, i) => (
                <tr key={i}>
                  {columns.map((c) => (
                    <td key={c.head} className={`py-2.5 px-4 text-slate-700 ${c.right ? "text-right tabular-nums" : ""} ${c.strong ? "font-bold text-slate-900" : ""}`}>
                      {c.cell(r)}
                    </td>
                  ))}
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={columns.length} className="py-6 text-center text-slate-500">
                  Nothing in this period.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Totals({ items }: { items: Array<[string, number | undefined]> }) {
  return (
    <dl className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {items.map(([label, value]) => (
        <div key={label} className="px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl">
          <dt className="text-[11px] font-semibold text-slate-500">{label}</dt>
          <dd className="text-lg font-black text-slate-900 mt-0.5">{signed(value || 0)}</dd>
        </div>
      ))}
    </dl>
  );
}

const amount = (head: string, key: string, strong = false): Column => ({ head, cell: (r) => signed(r[key]), right: true, strong });
const share: Column = { head: "Share", cell: (r) => `${r.percentage}%`, right: true };

/** The same tables that the CSV and PDF downloads print. */
export default function ReportView({ type, data }: { type: string; data: any }) {
  const note = data.filterText && <p className="text-xs text-slate-600">{data.filterText}</p>;
  if (type === "income-source") {
    const count: Column = { head: "Entries", cell: (r) => r.count, right: true };
    return (
      <>
        {note}
        <Totals items={[["Received", data.totalIncomeRupees], ["Refunded", data.refundsRupees], ["Income after refunds", data.netIncomeRupees]]} />
        <Table title="By income head" rows={data.heads} columns={[{ head: "Income head", cell: (r) => r.name, strong: true }, count, amount("Amount", "amountRupees", true), share]} />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Table title="By way of payment" rows={data.sources} columns={[{ head: "Source", cell: (r) => r.source, strong: true }, count, amount("Amount", "amountRupees", true), share]} />
          <Table title="By month" rows={data.monthlyTrend} columns={[{ head: "Month", cell: (r) => month(r.month), strong: true }, amount("Received", "amountRupees", true)]} />
        </div>
      </>
    );
  }
  if (type === "expenditure-sector") {
    const money = [{ head: "Vouchers", cell: (r: any) => r.voucherCount, right: true }, amount("Paid", "spentRupees", true), amount("Approved, not paid", "committedRupees")];
    return (
      <>
        {note}
        <Totals items={[["Paid", data.totalExpenditureRupees], ["Approved, not paid yet", data.committedRupees]]} />
        <Table
          title="By work area"
          rows={data.sectors}
          columns={[
            { head: "Work area", cell: (r) => r.name, strong: true },
            { head: "Expense heads", cell: (r) => r.heads.map((h: any) => `${h.head} ${inr(h.amountRupees)}`).join(", ") },
            ...money,
            share,
          ]}
        />
        <Table title="By initiative" rows={data.initiatives} columns={[{ head: "Initiative", cell: (r) => r.name, strong: true }, { head: "Work area", cell: (r) => r.sector }, ...money]} />
      </>
    );
  }
  if (type === "income-vs-expenditure") {
    return (
      <>
        {note}
        <Totals items={[["Income", data.totalIncomeRupees], ["Refunded", data.refundsRupees], ["Spent", data.totalExpenditureRupees], ["Income less refunds and spending", data.netSurplusRupees]]} />
        <Table
          rows={data.monthlyBreakdown}
          columns={[
            { head: "Month", cell: (r) => month(r.month), strong: true },
            amount("Income", "incomeRupees"),
            amount("Refunded", "refundsRupees"),
            amount("Spent", "expenseRupees"),
            amount("Difference", "netSurplusRupees", true),
          ]}
        />
      </>
    );
  }
  return (
    <>
      <Totals items={[["Budget", data.totalAllocatedRupees], ["Spent", data.totalSpentRupees], ["Left", data.remainingBalanceRupees]]} />
      <Table
        rows={data.sectors}
        columns={[
          { head: "Work area", cell: (r) => r.name, strong: true },
          { head: "Budget", cell: (r) => (r.status === "no_budget" ? "Not set" : inr(r.allocatedRupees)), right: true },
          amount("Spent", "spentRupees", true),
          { head: "Left", cell: (r) => (r.status === "no_budget" ? "–" : signed(r.remainingRupees)), right: true },
          { head: "Used", cell: (r) => (r.status === "no_budget" ? "–" : `${r.utilizationPercentage}%`), right: true },
          { head: "Status", cell: (r) => <span className={`font-bold ${BUDGET_STATUS[r.status]?.[1]}`}>{BUDGET_STATUS[r.status]?.[0] || r.status}</span> },
        ]}
      />
    </>
  );
}
