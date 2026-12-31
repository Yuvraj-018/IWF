import { Donation } from "../models/Donation.js";
import { Expense } from "../models/Expense.js";
import { Patient } from "../models/Patient.js";
import { Refund } from "../models/Refund.js";
import { expenseHeadName } from "../config/financeTaxonomy.js";
import { RECEIVED_DONATION } from "./reportService.js";

/** The money of a patient case, from the donation and expense registers. Nothing here is typed by hand. */
export interface PatientMoney {
  donations: number;
  /** Donations received for the patient, less refunds. */
  receivedRupees: number;
  paidRupees: number;
  /** Bills entered or approved but not paid yet. */
  unpaidRupees: number;
  unpaidBills: number;
  balanceRupees: number;
}

export const NO_MONEY: PatientMoney = { donations: 0, receivedRupees: 0, paidRupees: 0, unpaidRupees: 0, unpaidBills: 0, balanceRupees: 0 };
const rupees = (paise: number) => Math.round(paise) / 100;
const paiseOf = (d: { amount: number; amountPaise?: number }) => d.amountPaise || Math.round((d.amount || 0) * 100);

async function patientEntries(slugs: string[]) {
  const [donations, expenses] = await Promise.all([
    Donation.find({ patientSlug: { $in: slugs }, ...RECEIVED_DONATION })
      .select("patientSlug amount amountPaise paymentStatus paymentMode receiptNo donorName websiteConsent receivedDate createdAt")
      .sort({ createdAt: 1 })
      .lean(),
    Expense.find({ patientSlug: { $in: slugs }, status: { $in: ["submitted", "approved"] } })
      .select("patientSlug amountPaise status payment expenseNo date head payee.name description invoiceRef")
      .sort({ date: 1 })
      .lean(),
  ]);
  const partly = donations.filter((d) => d.paymentStatus === "Partially Refunded").map((d) => d._id);
  const refunds = partly.length
    ? await Refund.find({ donationId: { $in: partly }, status: { $in: ["processed", "approved"] } }).select("donationId amountPaise").lean()
    : [];
  const refunded = new Map<string, number>();
  for (const r of refunds) refunded.set(String(r.donationId), (refunded.get(String(r.donationId)) || 0) + r.amountPaise);
  return { donations: donations.map((d) => ({ ...d, netPaise: paiseOf(d) - (refunded.get(String(d._id)) || 0) })), expenses };
}

type Entries = Awaited<ReturnType<typeof patientEntries>>;

function addUp({ donations, expenses }: Entries): Map<string, PatientMoney> {
  const sums = new Map<string, { n: number; received: number; paid: number; unpaid: number; bills: number }>();
  const of = (slug: string) => {
    if (!sums.has(slug)) sums.set(slug, { n: 0, received: 0, paid: 0, unpaid: 0, bills: 0 });
    return sums.get(slug)!;
  };
  for (const d of donations) {
    const s = of(d.patientSlug!);
    s.n += 1;
    s.received += d.netPaise;
  }
  for (const e of expenses) {
    const s = of(e.patientSlug!);
    if (e.status === "approved" && e.payment?.status === "paid") s.paid += e.amountPaise;
    else {
      s.unpaid += e.amountPaise;
      s.bills += 1;
    }
  }
  return new Map(
    [...sums].map(([slug, s]) => [
      slug,
      {
        donations: s.n,
        receivedRupees: rupees(s.received),
        paidRupees: rupees(s.paid),
        unpaidRupees: rupees(s.unpaid),
        unpaidBills: s.bills,
        balanceRupees: rupees(s.received - s.paid),
      },
    ])
  );
}

export async function patientMoney(slugs: string[]): Promise<Map<string, PatientMoney>> {
  return slugs.length ? addUp(await patientEntries(slugs)) : new Map();
}

/** One case with every donation and bill. Donor names are given only to staff who may see donations. */
export async function patientAccounts(slug: string, showDonors: boolean) {
  const entries = await patientEntries([slug]);
  return {
    money: addUp(entries).get(slug) || NO_MONEY,
    donations: entries.donations.map((d) => ({
      date: d.receivedDate || d.createdAt,
      receiptNo: d.receiptNo,
      donor: showDonors ? d.donorName : "",
      mode: d.paymentMode,
      amountRupees: rupees(d.netPaise),
      partlyRefunded: d.paymentStatus === "Partially Refunded",
    })),
    bills: entries.expenses.map((e) => ({
      expenseNo: e.expenseNo,
      date: e.date,
      head: expenseHeadName(e.head),
      payee: e.payee?.name,
      description: e.description,
      invoiceRef: e.invoiceRef,
      amountRupees: rupees(e.amountPaise),
      state: e.status === "approved" ? (e.payment?.status === "paid" ? "Paid" : "To be paid") : "Waiting for approval",
      paidOn: e.payment?.status === "paid" ? e.payment.date : undefined,
    })),
  };
}

/** Money can be entered against a patient only while the case is open. */
export async function openPatientError(slug: string): Promise<string | null> {
  const patient = await Patient.findOne({ slug }).select("name status closing.status archivedAt").lean();
  if (!patient) return "This patient case was not found.";
  if (patient.archivedAt) return `The case of ${patient.name} is removed. Bring it back first.`;
  if (patient.status === "Closed") return `The case of ${patient.name} is closed. Reopen it first.`;
  if (patient.closing?.status === "requested") return `The case of ${patient.name} is waiting to be closed. Send it back first.`;
  return null;
}
