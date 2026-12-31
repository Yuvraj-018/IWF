// IWF/cms/src/services/financeApi.ts
// Typed API client for Financial Reporting & Accounting Engine

import { fitForUpload } from "./fitForUpload";

export const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

function getHeaders(isFormData = false): HeadersInit {
  const token = localStorage.getItem("islah_admin_token");
  const headers: Record<string, string> = {};

  if (!isFormData) {
    headers["Content-Type"] = "application/json";
  }

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  return headers;
}

/** Every request with the same error handling: the server's own message, or a plain one. */
async function request(path: string, init: { method?: string; body?: unknown } = {}): Promise<any> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: init.method || "GET",
    headers: getHeaders(),
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.message || "The server did not answer. Please try again.");
  return data;
}

function query(params: object): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "" && v !== "all") q.set(k, String(v));
  return q.size ? `?${q}` : "";
}

/** Work area, initiative and office: narrows the finance dashboard and every report. */
export interface FinanceScope {
  workAreaId?: string;
  initiativeId?: string;
  office?: string;
}

export interface ReportFilters extends FinanceScope {
  fy?: string;
  from?: string;
  to?: string;
}

export interface Register80GFilters {
  fy?: string;
  from?: string;
  to?: string;
  certificate?: "" | "issued" | "pending";
  pan?: "" | "valid" | "missing";
  search?: string;
  /** Donations whose donor did not ask for 80G. */
  notAsked?: boolean;
}

export interface TaxonomyItem {
  code: string;
  name: string;
}

export interface FinanceTaxonomy {
  workAreas: TaxonomyItem[];
  generalFund: TaxonomyItem;
  incomeHeads: TaxonomyItem[];
  expenseHeads: TaxonomyItem[];
  offices: TaxonomyItem[];
  fundingSources: TaxonomyItem[];
  initiatives: Array<{ id: string; name: string; workArea: string }>;
  /** Open patient cases. */
  patients?: Array<{ slug: string; name: string }>;
  /** ISLAH's bank account as saved in the CMS, e.g. "Bihar Gramin Bank, A/c ending 9725". */
  bankAccount: string;
}

let taxonomyCache: FinanceTaxonomy | null = null;
/** Read again after a minute, so a new initiative or patient can be chosen. */
let taxonomyReadAt = 0;

export interface OverviewQueryParams extends FinanceScope {
  from?: string;
  to?: string;
  interval?: "daily" | "weekly" | "monthly";
}

export interface FinancialDashboardOverviewData {
  period: {
    from: string;
    to: string;
    interval: string;
  };
  kpis: {
    totalDonations: { amount: number; amountPaise: number; formatted: string };
    totalDonationsDelta: number | null;
    onlineDonations: { amount: number; amountPaise: number; formatted: string };
    onlineDonationsShare: number;
    onlineDonationsDelta: number | null;
    offlineDonations: { amount: number; amountPaise: number; formatted: string };
    offlineDonationsShare: number;
    offlineDonationsDelta: number | null;
    pendingPayments: { amount: number; amountPaise: number; formatted: string; count: number; delta: number | null };
    receiptsIssued: { count: number; deliveryRate: number | null; delta: number | null };
    grossReceived?: { amountPaise: number; formatted: string };
    gatewayFees?: { amountPaise: number; formatted: string };
    partRefunds?: { amountPaise: number; formatted: string };
    netReceived?: { amountPaise: number; formatted: string };
    manualAwaitingApproval?: { count: number; amount: number; formatted: string };
  };
  donationTrends: {
    data: Array<{
      label: string;
      total: number;
      online: number;
      offline: number;
      corporate: number;
      other: number;
    }>;
    summary: {
      total: number;
      growthPercentage: number | null;
      breakdown: {
        online: number;
        offline: number;
        corporate: number;
        other: number;
      };
    };
  };
  donationsByCategory: {
    total: number;
    categories: Array<{
      code: string;
      name: string;
      amount: number;
      percentage: number;
      color: string;
    }>;
  };
  recentTransactions: Array<{
    id: string;
    receiptNo?: string;
    date: string;
    donorName: string;
    amount: number;
    formattedAmount: string;
    paymentMethod: string;
    status: string;
  }>;
  expenseSummary: {
    totalExpenses: number;
    formattedTotal: string;
    categories: Array<{
      head: string;
      amount: number;
      percentage: number;
      color: string;
    }>;
  };
  monthlyFinancialSummary: {
    income: number;
    formattedIncome: string;
    incomeDelta: number | null;
    expenses: number;
    formattedExpenses: string;
    expenseDelta: number | null;
    netBalance: number;
    formattedNetBalance: string;
  };
  recentProgrammeUpdates?: Array<{
    id: string;
    title: string;
    workArea: string;
    periodFrom: string;
    periodTo: string;
    reached: number;
    progressPct?: number;
    onWebsite: boolean;
    approvedAt?: string;
  }>;
  recentActivity: Array<{
    id: string;
    type: string;
    title: string;
    subtitle: string;
    timeAgo: string;
    icon: string;
    color: string;
  }>;
  checks?: {
    incomeAwaitingReconciliation: { count: number; amount: number; formatted: string };
    expensesAwaitingApproval: number;
    unpaidCommitments: { count: number; amount: number; formatted: string };
    impactUpdatesAwaitingReview: number;
    programmesAwaitingUpdate: number;
    spendByWorkArea: Array<{ code: string; name: string; amount: number }>;
  };
}

export interface TransactionItem {
  _id: string;
  receiptNo: string;
  certificateNo?: string;
  transactionId?: string;
  donorName: string;
  donorType?: string;
  email: string;
  phone: string;
  countryCode?: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  amount: number;
  amountPaise?: number;
  paymentMode: string;
  paymentStatus: "Success" | "Pending" | "Failed" | "Refunded";
  financialType: string;
  workAreaId: string;
  initiativeId?: string;
  taxExemption: boolean;
  pan?: string;
  razorpayPaymentId?: string;
  razorpayOrderId?: string;
  razorpaySignature?: string;
  notes?: string;
  createdAt: string;
  receivedDate?: string;
  approvalStatus?: "submitted" | "approved" | "rejected";
  approval?: { by?: string; at?: string; comments?: string };
  submittedBy?: string;
  receiptEmailSentAt?: string;
  certificate80G?: { number?: string; issuedOn?: string };
  isPublicConsent?: boolean;
  /** Hidden from staff who may not see donors' contact details. */
  panFileUrl?: string;
  donorPhotoUrl?: string;
  evidenceUrls?: string[];
  /** The other answers of the donation form. */
  metadata?: Record<string, any>;
  englishTranslation?: { text: string; by?: string; at?: string };
}

export interface TransactionFilterParams {
  search?: string;
  paymentMode?: string;
  paymentStatus?: string;
  workAreaId?: string;
  taxExemption?: string;
  fy?: string;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

export interface ReceiptItem {
  receiptNo: string;
  certificateNo: string;
  donorName: string;
  email: string;
  phone?: string;
  issueDate: string;
  amount: number;
  cause: string;
  taxExemption: boolean;
  pan?: string;
  deliveryStatus: "Sent" | "Not sent";
  verificationStatus: "Verified" | "Pending";
}

export interface ExpenseItem {
  _id: string;
  expenseNo: string;
  date: string;
  amount: number;
  amountPaise: number;
  head: string;
  workAreaId: string;
  initiativeId?: string;
  patientSlug?: string;
  payee: {
    name: string;
    pan?: string;
    gstin?: string;
    bankDetails?: string;
  };
  invoiceRef?: string;
  description: string;
  evidenceUrls: string[];
  office?: string;
  fundingSource?: string;
  reconciledAt?: string;
  /** The day the money left the bank, from the matched statement line. */
  bankDate?: string;
  /** submitted → approved → paid → reconciled, or returned / rejected / cancelled. */
  lifecycle?: string;
  status: "submitted" | "approved" | "returned" | "rejected" | "cancelled";
  payment: {
    status: "unpaid" | "paid";
    date?: string;
    method?: string;
    reference?: string;
    recordedBy?: string;
    recordedAt?: string;
  };
  approval: {
    status: string;
    reviewedBy?: string;
    reviewedAt?: string;
    comments?: string;
  };
  createdBy: string;
  createdAt: string;
}

export interface BudgetOverview {
  success: boolean;
  fy: string;
  summary: {
    totalAllocated: number;
    totalSpent: number;
    totalPayable: number;
    totalRemaining: number;
    overallUtilization: number;
  };
  sectorBudgets: Array<{
    code: string;
    name: string;
    allocated: number;
    spent: number;
    /** Approved bills that are still to be paid. */
    payable: number;
    remaining: number;
    utilization: number;
    status: string;
    /** False until someone enters a budget for this work area and year. */
    isSet: boolean;
  }>;
}

export const financeApi = {
  /**
   * Fetch overview metrics, charts and feeds
   */
  async getFinancialDashboardOverview(params: OverviewQueryParams = {}): Promise<{
    success: boolean;
    data: FinancialDashboardOverviewData;
    message?: string;
  }> {
    const query = new URLSearchParams();
    if (params.from) query.set("from", params.from);
    if (params.to) query.set("to", params.to);
    if (params.interval) query.set("interval", params.interval);

    const res = await fetch(`${API_BASE_URL}/finance/dashboard/overview?${query.toString()}`, {
      headers: getHeaders(),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || `Failed to fetch overview: status ${res.status}`);
    }

    return res.json();
  },

  /**
   * Fetch Transactions List with advanced filtering & pagination
   */
  async getTransactions(params: TransactionFilterParams = {}): Promise<{
    success: boolean;
    data: TransactionItem[];
    stats?: {
      totalAmount: number;
      successCount: number;
      pendingCount: number;
      failedCount: number;
    };
    pagination: {
      total: number;
      page: number;
      limit: number;
      pages: number;
    };
  }> {
    const query = new URLSearchParams();
    if (params.search) query.set("search", params.search);
    if (params.paymentMode && params.paymentMode !== "all") query.set("paymentMode", params.paymentMode);
    if (params.paymentStatus && params.paymentStatus !== "all") query.set("paymentStatus", params.paymentStatus);
    if (params.workAreaId && params.workAreaId !== "all") query.set("workAreaId", params.workAreaId);
    if (params.taxExemption && params.taxExemption !== "all") query.set("taxExemption", params.taxExemption);
    if (params.fy && params.fy !== "all") query.set("fy", params.fy);
    if (params.from) query.set("from", params.from);
    if (params.to) query.set("to", params.to);
    if (params.page) query.set("page", String(params.page));
    if (params.limit) query.set("limit", String(params.limit));

    const res = await fetch(`${API_BASE_URL}/finance/donations?${query.toString()}`, {
      headers: getHeaders(),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || `Failed to fetch transactions: status ${res.status}`);
    }

    return res.json();
  },

  /**
   * Alias for getTransactions to query donations register
   */
  async getDonations(params: TransactionFilterParams = {}) {
    return this.getTransactions(params);
  },

  /**
   * Fetch Receipts & Acknowledgements Register
   */
  async getReceipts(params: { search?: string; taxExemption?: string; page?: number; limit?: number } = {}): Promise<{
    success: boolean;
    data: ReceiptItem[];
    pagination: { total: number; page: number; limit: number; pages: number };
    /** Totals across all issued receipts; sent with page 1 only. */
    summary?: { totalIssued: number; with80G: number; emailed: number } | null;
  }> {
    const query = new URLSearchParams();
    if (params.search) query.set("search", params.search);
    if (params.taxExemption && params.taxExemption !== "all") query.set("taxExemption", params.taxExemption);
    if (params.page) query.set("page", String(params.page));
    if (params.limit) query.set("limit", String(params.limit));

    const res = await fetch(`${API_BASE_URL}/finance/receipts?${query.toString()}`, {
      headers: getHeaders(),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || "Failed to fetch receipts register");
    }

    return res.json();
  },

  /**
   * Download official 80G Receipt PDF directly in browser
   */
  async downloadReceiptPdf(receiptNo: string): Promise<void> {
    const res = await fetch(`${API_BASE_URL}/finance/receipts/${encodeURIComponent(receiptNo)}/pdf`, {
      headers: getHeaders(),
    });

    if (!res.ok) {
      throw new Error(`Failed to download PDF for Receipt #${receiptNo}`);
    }

    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ISLAH_80G_Receipt_${receiptNo.replace(/[^\w-]+/g, "-")}.pdf`;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  },

  /**
   * Re-send official 80G receipt email to donor
   */
  async resendReceiptEmail(receiptNo: string): Promise<{ success: boolean; message: string }> {
    const res = await fetch(`${API_BASE_URL}/finance/receipts/${encodeURIComponent(receiptNo)}/resend`, {
      method: "POST",
      headers: getHeaders(),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || "Failed to re-send receipt email");
    }
    return data;
  },

  /**
   * Record manual offline donation (Dual-entry ledger + Atomic Counter)
   */
  async recordManualDonation(payload: {
    /** The patient case it is for. */
    patientSlug?: string;
    donorName: string;
    donorType?: string;
    email?: string;
    phone?: string;
    pan?: string;
    amount: number;
    paymentMode: string;
    paymentReference?: string;
    financialType?: string;
    workAreaId?: string;
    initiativeId?: string;
    incomeHead?: string;
    office?: string;
    receivedDate?: string;
    evidenceUrls?: string[];
    taxExemption?: boolean;
    isPublicConsent?: boolean;
    notes?: string;
  }) {
    const res = await fetch(`${API_BASE_URL}/finance/donations/manual`, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify(payload),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || "Failed to record manual donation");
    }
    return data;
  },

  /** Classification lists (work areas, income/expense heads, offices, funding sources). Cached for the session. */
  async getTaxonomy(): Promise<FinanceTaxonomy> {
    if (taxonomyCache && Date.now() - taxonomyReadAt < 60_000) return taxonomyCache;
    const res = await fetch(`${API_BASE_URL}/finance/taxonomy`, { headers: getHeaders() });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.message || "Failed to load finance classifications");
    taxonomyCache = data.data as FinanceTaxonomy;
    taxonomyReadAt = Date.now();
    return taxonomyCache;
  },

  /** Manual income entries awaiting a second finance user's approval. */
  async getDonors(params: { page?: number; limit?: number; search?: string; sort?: "total" | "recent"; consent?: "public" } = {}) {
    const q = new URLSearchParams();
    q.set("page", String(params.page || 1));
    q.set("limit", String(params.limit || 25));
    if (params.search) q.set("search", params.search);
    if (params.sort) q.set("sort", params.sort);
    if (params.consent) q.set("consent", params.consent);
    const res = await fetch(`${API_BASE_URL}/finance/donors?${q.toString()}`, { headers: getHeaders() });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Failed to load donor directory");
    return data as {
      success: boolean;
      data: Array<{
        key: string;
        donorName: string;
        donorType?: string;
        email: string;
        phone: string;
        city: string;
        state: string;
        totalAmount: number;
        donations: number;
        firstDonationAt: string;
        lastDonationAt: string;
        publicConsent: boolean;
        hasPan: boolean;
      }>;
      summary: { donors: number; totalAmount: number; repeatDonors: number };
      pagination: { page: number; pages: number; total: number; limit: number };
    };
  },

  async getPendingManualIncome(status: "submitted" | "rejected" = "submitted"): Promise<{ success: boolean; data: any[] }> {
    const res = await fetch(`${API_BASE_URL}/finance/donations/pending-approval?status=${status}`, { headers: getHeaders() });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Failed to load pending income entries");
    return data;
  },

  async reviewManualIncome(id: string, payload: { action: "approve" | "reject"; comments?: string }) {
    const res = await fetch(`${API_BASE_URL}/finance/donations/${id}/review`, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Failed to review income entry");
    return data;
  },

  /**
   * Expense Management: List Expenses with tab stages
   */
  async getExpenses(params: {
    stage?: string;
    status?: string;
    head?: string;
    workAreaId?: string;
    office?: string;
    fundingSource?: string;
    fy?: string;
    search?: string;
    page?: number;
    limit?: number;
  } = {}): Promise<{
    success: boolean;
    data: ExpenseItem[];
    stats: {
      totalAmount: number;
      pendingCount: number;
      pendingAmount: number;
      unpaidCount: number;
      unpaidAmount: number;
      paidAmount: number;
    };
    pagination: { total: number; page: number; limit: number; pages: number };
  }> {
    const query = new URLSearchParams();
    if (params.stage && params.stage !== "all") query.set("stage", params.stage);
    if (params.status && params.status !== "all") query.set("status", params.status);
    if (params.head && params.head !== "all") query.set("head", params.head);
    if (params.workAreaId && params.workAreaId !== "all") query.set("workAreaId", params.workAreaId);
    if (params.fy && params.fy !== "all") query.set("fy", params.fy);
    if (params.office && params.office !== "all") query.set("office", params.office);
    if (params.fundingSource && params.fundingSource !== "all") query.set("fundingSource", params.fundingSource);
    if (params.search) query.set("search", params.search);
    if (params.page) query.set("page", String(params.page));
    if (params.limit) query.set("limit", String(params.limit));

    const res = await fetch(`${API_BASE_URL}/finance/expenses?${query.toString()}`, {
      headers: getHeaders(),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || "Failed to fetch expenses");
    }

    return res.json();
  },

  /**
   * Record an expense voucher
   */
  async addExpense(payload: {
    /** The patient case it is for. */
    patientSlug?: string;
    date: string;
    amount: number;
    head: string;
    workAreaId: string;
    initiativeId?: string;
    payeeName: string;
    payeePan?: string;
    payeeGstin?: string;
    payeeBankDetails?: string;
    invoiceRef?: string;
    description: string;
    paymentMethod?: string;
    evidenceUrls?: string[];
    office?: string;
    fundingSource?: string;
  }) {
    const res = await fetch(`${API_BASE_URL}/finance/expenses`, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify(payload),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || "Failed to record expense");
    }
    return data;
  },

  /**
   * Review Expense: Approve, Return for corrections, or Reject
   */
  async reviewExpense(id: string, payload: { action: "approve" | "return" | "reject"; comments?: string }) {
    const res = await fetch(`${API_BASE_URL}/finance/expenses/${id}/review`, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify(payload),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || "Failed to review expense");
    }
    return data;
  },

  /**
   * Record Bank Payout for Approved Expense
   */
  async recordExpensePayment(id: string, payload: {
    paymentDate: string;
    paymentMethod?: string;
    reference: string;
    bankAccountId?: string;
  }) {
    const res = await fetch(`${API_BASE_URL}/finance/expenses/${id}/pay`, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify(payload),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || "Failed to record expense payment");
    }
    return data;
  },

  /**
   * Reverse / Cancel Expense
   */
  async reverseExpense(id: string, reason?: string) {
    const res = await fetch(`${API_BASE_URL}/finance/expenses/${id}/reverse`, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify({ reason }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || "Failed to reverse expense");
    }
    return data;
  },

  /**
   * Budget Management: Get FY Budgets
   */
  async getBudgets(fy?: string): Promise<BudgetOverview> {
    const query = fy ? `?fy=${fy}` : "";
    const res = await fetch(`${API_BASE_URL}/finance/budgets${query}`, {
      headers: getHeaders(),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || "Failed to fetch budget allocations");
    }

    return res.json();
  },

  /**
   * Budget Management: Update / Configure Budget
   */
  async setBudget(payload: { fy: string; workAreaId: string; allocatedAmount: number; initiativeId?: string }) {
    const res = await fetch(`${API_BASE_URL}/finance/budgets`, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify(payload),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || "Failed to update budget");
    }
    return data;
  },

  /**
   * Bank Accounts
   */
  async getBankAccounts(): Promise<{ success: boolean; data: any[] }> {
    const res = await fetch(`${API_BASE_URL}/finance/reconciliation/accounts`, {
      headers: getHeaders(),
    });
    if (!res.ok) {
      throw new Error("Failed to load bank accounts");
    }
    return res.json();
  },

  /**
   * Bank Statements
   */
  async getBankStatements(): Promise<{ success: boolean; data: any[] }> {
    const res = await fetch(`${API_BASE_URL}/finance/reconciliation/statements`, {
      headers: getHeaders(),
    });
    if (!res.ok) {
      throw new Error("Failed to load statements");
    }
    return res.json();
  },

  /**
   * Upload Statement CSV
   */
  async uploadBankStatement(payload: { csvContent: string; bankAccountId?: string }) {
    const res = await fetch(`${API_BASE_URL}/finance/reconciliation/upload`, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || "Failed to upload bank statement");
    }
    return data;
  },

  /**
   * Get Statement Lines with analytics summary
   */
  async getStatementLines(params: {
    statementId?: string;
    matchStatus?: string;
    search?: string;
    page?: number;
    limit?: number;
  }) {
    const searchParams = new URLSearchParams();
    if (params.statementId) searchParams.set("statementId", params.statementId);
    if (params.matchStatus) searchParams.set("matchStatus", params.matchStatus);
    if (params.search) searchParams.set("search", params.search);
    if (params.page) searchParams.set("page", String(params.page));
    if (params.limit) searchParams.set("limit", String(params.limit));

    const res = await fetch(`${API_BASE_URL}/finance/reconciliation/lines?${searchParams.toString()}`, {
      headers: getHeaders(),
    });
    if (!res.ok) {
      throw new Error("Failed to load statement lines");
    }
    return res.json();
  },

  /**
   * Trigger Auto-Matching
   */
  async triggerAutoMatch(statementId?: string) {
    const res = await fetch(`${API_BASE_URL}/finance/reconciliation/auto-match`, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify({ statementId }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || "Failed to run auto-match");
    }
    return data;
  },

  /**
   * Confirm Match
   */
  async confirmStatementMatch(payload: { lineId: string; ledgerEntryId?: string; settlementId?: string; note?: string }) {
    const res = await fetch(`${API_BASE_URL}/finance/reconciliation/match`, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || "Failed to confirm match");
    }
    return data;
  },

  /** Marks a bank line as being looked into, with the reason. */
  async reviewStatementLine(payload: { lineId: string; note: string }) {
    return request("/finance/reconciliation/review", { method: "POST", body: payload });
  },

  // ── Online payments (Razorpay) ──
  async getPaymentAttempts(params: { status?: string; kind?: string; search?: string; from?: string; to?: string; page?: number; limit?: number }) {
    return request(`/finance/online/attempts${query(params)}`);
  },
  async checkPaymentAttempt(orderId: string): Promise<{ paid: boolean; message: string }> {
    return request(`/finance/online/attempts/${encodeURIComponent(orderId)}/check`, { method: "POST", body: {} });
  },
  async getSettlements(page = 1) {
    return request(`/finance/online/settlements${query({ page, limit: 20 })}`);
  },
  async fetchSettlements(): Promise<{ message: string }> {
    return request("/finance/online/settlements/fetch", { method: "POST", body: {} });
  },
  async getDisputes() {
    return request("/finance/online/disputes");
  },
  async getMissingMembershipFees(): Promise<{ data: { count: number; amountRupees: number } }> {
    return request("/finance/online/membership-fees");
  },
  async addMissingMembershipFees(): Promise<{ message: string }> {
    return request("/finance/online/membership-fees", { method: "POST", body: {} });
  },

  /** Changes a returned voucher and sends it for review again. */
  async correctExpense(id: string, payload: object): Promise<{ message: string }> {
    return request(`/finance/expenses/${id}`, { method: "PATCH", body: payload });
  },

  /** A bill, cheque photo or bank slip. Kept private: only finance staff can open it. */
  async uploadEvidence(file: File): Promise<string> {
    const fd = new FormData();
    fd.append("folder", "islah/finance/confidential");
    fd.append("isPrivate", "true");
    fd.append("file", await fitForUpload(file));
    const res = await fetch(`${API_BASE_URL}/upload/single`, { method: "POST", headers: getHeaders(true), body: fd });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.file?.url) throw new Error(data?.message || "The file could not be uploaded");
    return data.file.url;
  },

  /**
   * Unmatch Line
   */
  async unmatchStatementLine(lineId: string) {
    const res = await fetch(`${API_BASE_URL}/finance/reconciliation/unmatch`, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify({ lineId }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || "Failed to unmatch line");
    }
    return data;
  },

  /**
   * Get Candidate Ledger Matches for a Line
   */
  async getLineCandidates(lineId: string) {
    const res = await fetch(`${API_BASE_URL}/finance/reconciliation/lines/${lineId}/candidates`, {
      headers: getHeaders(),
    });
    if (!res.ok) {
      throw new Error("Failed to load candidate matches");
    }
    return res.json();
  },

  /**
   * Record Unmatched Credit as Direct Income
   */
  async recordDirectIncome(payload: {
    lineId: string;
    donorName: string;
    donorType?: string;
    email?: string;
    phone?: string;
    pan?: string;
    workAreaId?: string;
    financialType?: string;
    incomeHead?: string;
    office?: string;
    taxExemption?: boolean;
  }) {
    const res = await fetch(`${API_BASE_URL}/finance/reconciliation/direct-income`, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || "Failed to record direct income");
    }
    return data;
  },

  /**
   * Ignore Statement Line
   */
  async ignoreStatementLine(payload: { lineId: string; reason?: string }) {
    const res = await fetch(`${API_BASE_URL}/finance/reconciliation/ignore`, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || "Failed to ignore statement line");
    }
    return data;
  },

  /**
   * List Refunds
   */
  async getRefunds(params?: {
    status?: string;
    search?: string;
    from?: string;
    to?: string;
    page?: number;
    limit?: number;
  }) {
    const searchParams = new URLSearchParams();
    if (params?.status) searchParams.set("status", params.status);
    if (params?.search) searchParams.set("search", params.search);
    if (params?.from) searchParams.set("from", params.from);
    if (params?.to) searchParams.set("to", params.to);
    if (params?.page) searchParams.set("page", String(params.page));
    if (params?.limit) searchParams.set("limit", String(params.limit));

    const res = await fetch(`${API_BASE_URL}/finance/refunds?${searchParams.toString()}`, {
      headers: getHeaders(),
    });
    if (!res.ok) {
      throw new Error("Failed to load refunds");
    }
    return res.json();
  },

  /**
   * Process Refund
   */
  async processRefund(payload: {
    donationId: string;
    amount?: number;
    amountPaise?: number;
    reason: string;
    notes?: string;
  }) {
    const res = await fetch(`${API_BASE_URL}/finance/refunds`, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || "Failed to process refund");
    }
    return data;
  },

  /**
   * Get Refund by ID
   */
  async getRefund(id: string) {
    const res = await fetch(`${API_BASE_URL}/finance/refunds/${id}`, {
      headers: getHeaders(),
    });
    if (!res.ok) {
      throw new Error("Failed to load refund details");
    }
    return res.json();
  },

  /**
   * Financial Reports Suite
   */
  async getReport(type: "income-source" | "expenditure-sector" | "income-vs-expenditure" | "budget-variance", filters: ReportFilters = {}) {
    return request(`/finance/reports/${type}${query(filters)}`);
  },

  async getTax80GRegisterReport(params: Register80GFilters = {}) {
    const searchParams = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) if (value) searchParams.set(key, String(value));

    const res = await fetch(`${API_BASE_URL}/finance/reports/80g-register?${searchParams.toString()}`, {
      headers: getHeaders(),
    });
    if (!res.ok) throw new Error((await res.json().catch(() => null))?.message || "Failed to load 80G tax exemption register");
    return res.json();
  },

  /** Marks the 80G certificate of these donations as issued, or as pending again. */
  async set80GCertificate(body: { ids: string[]; issued: boolean; number?: string; issuedOn?: string }): Promise<{ message: string }> {
    const res = await fetch(`${API_BASE_URL}/finance/80g/certificates`, { method: "POST", headers: getHeaders(), body: JSON.stringify(body) });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(data?.message || "Could not save the certificate status");
    return data;
  },

  async correct80GPan(id: string, pan: string): Promise<{ message: string }> {
    const res = await fetch(`${API_BASE_URL}/finance/80g/${id}/pan`, { method: "PATCH", headers: getHeaders(), body: JSON.stringify({ pan }) });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(data?.message || "Could not save the PAN");
    return data;
  },

  /**
   * Export Report (Downloads CSV or PDF blob)
   */
  async exportReport(params: {
    reportType: string;
    format: "csv" | "pdf";
  } & ReportFilters & Register80GFilters): Promise<Blob> {
    const searchParams = new URLSearchParams();
    searchParams.set("reportType", params.reportType);
    searchParams.set("format", params.format);
    if (params.fy) searchParams.set("fy", params.fy);
    if (params.from) searchParams.set("from", params.from);
    if (params.to) searchParams.set("to", params.to);
    for (const key of ["workAreaId", "initiativeId", "office", "certificate", "pan", "search", "notAsked"] as const) {
      if (params[key]) searchParams.set(key, String(params[key]));
    }

    const res = await fetch(`${API_BASE_URL}/finance/reports/export?${searchParams.toString()}`, {
      headers: getHeaders(),
    });
    if (!res.ok) throw new Error("Failed to export report");
    return res.blob();
  },

  /**
   * Public Transparency Snapshot Operations
   */
  async publishTransparencySnapshot(payload: { fy: string; title?: string; notes?: string }) {
    const res = await fetch(`${API_BASE_URL}/finance/transparency/publish`, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Failed to publish snapshot");
    return data;
  },

  async getTransparencySnapshots() {
    const res = await fetch(`${API_BASE_URL}/finance/transparency/snapshots`, {
      headers: getHeaders(),
    });
    if (!res.ok) throw new Error("Failed to load snapshots");
    return res.json();
  },

  async toggleSnapshotPublish(id: string) {
    const res = await fetch(`${API_BASE_URL}/finance/transparency/snapshots/${id}/toggle`, {
      method: "POST",
      headers: getHeaders(),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Failed to toggle snapshot");
    return data;
  },
};
