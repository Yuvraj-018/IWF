import { toast } from "sonner";
import { fitForUpload } from "./fitForUpload";
import { apiCache, CacheOptions } from "./cache";
import { apiFetch, API_BASE_URL, getAuthHeaders } from "./httpClient";

function getHeaders(isFormData = false): HeadersInit {
  return getAuthHeaders(isFormData);
}

/** Page params every paginated CMS list accepts. Backend paging is opt-in: it only pages when these are sent. */
export interface PageQuery {
  page?: number;
  limit?: number;
}

export interface Pagination {
  total: number;
  page: number;
  limit: number;
  pages: number;
}

/** Builds "?a=1&b=2" from defined, non-empty values ("" when nothing is set). */
function toQuery(params: Record<string, string | number | boolean | undefined | null>): string {
  const q = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    q.set(key, String(value));
  }
  const str = q.toString();
  return str ? `?${str}` : "";
}

/** Loads every page of a paged list, for screens that count or filter the whole list themselves. */
export async function fetchAllPages(
  load: (page: number, limit: number) => Promise<any>,
  limit = 100
): Promise<any> {
  const first = await load(1, limit);
  const pages = Math.min(first?.pagination?.pages || 1, 200);
  if (!first?.success || !Array.isArray(first.data) || pages < 2) return first;
  const data = [...first.data];
  for (let from = 2; from <= pages; from += 4) {
    const batch = Array.from({ length: Math.min(4, pages - from + 1) }, (_, i) => load(from + i, limit));
    for (const res of await Promise.all(batch)) {
      if (!res?.success || !Array.isArray(res.data)) throw new Error(res?.message || "Could not load the full list");
      data.push(...res.data);
    }
  }
  return { ...first, data, count: data.length };
}

/** What a list of applications can be narrowed by. Dates are "YYYY-MM-DD", India time. */
export interface ApplicationFilters {
  status?: string;
  search?: string;
  position?: string;
  qualification?: string;
  experience?: string;
  state?: string;
  /** Language the form was filled in, e.g. "ur". */
  language?: string;
  from?: string;
  to?: string;
}

export interface ApplicationSummary {
  total: number;
  byStatus: Record<string, number>;
  byPosition: Array<{ position: string; total: number; statuses: Record<string, number> }>;
  options: { positions: string[]; qualifications: string[]; experiences: string[]; states: string[]; languages?: string[] };
}

export const api = {
  // ── Cache Controls ──
  invalidateCache(tag?: string) {
    if (tag) {
      apiCache.invalidateTag(tag);
    } else {
      apiCache.clear();
    }
  },

  // ── Authentication ──
  async login(email: string, password: string, turnstileToken?: string) {
    const res = await fetch(`${API_BASE_URL}/auth/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, turnstileToken }),
    });
    return res.json();
  },

  async getMe() {
    return apiFetch("/auth/admin/me");
  },

  // ── Password Management & Acceptance ──
  async acceptInvite(token: string, newPassword: string) {
    return apiFetch("/auth/admin/accept-invite", {
      method: "POST",
      body: JSON.stringify({ token, newPassword }),
    });
  },

  async changePassword(newPassword: string, currentPassword?: string) {
    const body: Record<string, string> = { newPassword };
    if (currentPassword) body.currentPassword = currentPassword;
    return apiFetch("/auth/admin/change-password", {
      method: "POST",
      body: JSON.stringify(body),
    });
  },

  // ── High-Risk Re-Authentication ──
  async reauthenticate(password?: string) {
    const body: Record<string, string> = {};
    if (password) body.password = password;
    return apiFetch("/auth/admin/reauth", {
      method: "POST",
      body: JSON.stringify(body),
    });
  },

  // ── Staff Accounts Governance APIs ──
  async listStaff(params: { page?: number; limit?: number; search?: string; role?: string; status?: string } = {}) {
    const query = new URLSearchParams();
    if (params.page) query.set("page", String(params.page));
    if (params.limit) query.set("limit", String(params.limit || 20));
    if (params.search) query.set("search", params.search);
    if (params.role) query.set("role", params.role);
    if (params.status) query.set("status", params.status);
    const q = query.toString() ? `?${query.toString()}` : "";
    return apiFetch(`/admin/staff${q}`);
  },

  async getStaffById(id: string) {
    return apiFetch(`/admin/staff/${id}`);
  },

  async inviteStaff(data: { name: string; email: string; roles: string[]; scope?: any; initialPassword?: string }) {
    return apiFetch("/admin/staff/invite", {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  async updateStaff(id: string, data: { name?: string; roles?: string[]; scope?: any; directPermissions?: any }) {
    return apiFetch(`/admin/staff/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    });
  },

  async deactivateStaff(id: string) {
    return apiFetch(`/admin/staff/${id}/deactivate`, {
      method: "POST",
      body: JSON.stringify({}),
    });
  },

  async reactivateStaff(id: string) {
    return apiFetch(`/admin/staff/${id}/reactivate`, {
      method: "POST",
      body: JSON.stringify({}),
    });
  },

  async resetStaffCredentials(id: string, temporaryPassword?: string) {
    return apiFetch(`/admin/staff/${id}/reset-password`, {
      method: "POST",
      body: JSON.stringify({ temporaryPassword }),
    });
  },

  async forceSignoutStaff(id: string) {
    return apiFetch(`/admin/staff/${id}/force-signout`, {
      method: "POST",
      body: JSON.stringify({}),
    });
  },

  // ── Roles & Permissions Registry APIs ──
  async getPermissionsRegistry() {
    return apiFetch("/admin/roles/permissions-registry");
  },

  async listRoles(params: PageQuery = {}) {
    return apiFetch(`/admin/roles${toQuery({ ...params })}`);
  },

  async getRoleByKey(key: string) {
    return apiFetch(`/admin/roles/${key}`);
  },

  async createRole(data: { key: string; name: string; description?: string; permissions: string[] }) {
    return apiFetch("/admin/roles", {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  async updateRole(key: string, data: { name?: string; description?: string; permissions?: string[] }) {
    return apiFetch(`/admin/roles/${key}`, {
      method: "PUT",
      body: JSON.stringify(data),
    });
  },

  async deleteRole(key: string) {
    return apiFetch(`/admin/roles/${key}`, {
      method: "DELETE",
    });
  },

  // ── Audit Logs & Governance APIs ──
  async listAuditLogs(params: {
    page?: number;
    limit?: number;
    actor?: string;
    action?: string;
    resourceType?: string;
    outcome?: string;
    severity?: string;
    startDate?: string;
    endDate?: string;
  } = {}) {
    const query = new URLSearchParams();
    if (params.page) query.set("page", String(params.page));
    if (params.limit) query.set("limit", String(params.limit || 25));
    if (params.actor) query.set("actor", params.actor);
    if (params.action) query.set("action", params.action);
    if (params.resourceType) query.set("resourceType", params.resourceType);
    if (params.outcome) query.set("outcome", params.outcome);
    if (params.severity) query.set("severity", params.severity);
    if (params.startDate) query.set("startDate", params.startDate);
    if (params.endDate) query.set("endDate", params.endDate);
    const q = query.toString() ? `?${query.toString()}` : "";
    return apiFetch(`/admin/audit-logs${q}`);
  },

  async listVolunteerTasks(params: PageQuery = {}) {
    return apiFetch(`/volunteer-tasks${toQuery({ ...params })}`);
  },

  async createVolunteerTask(data: {
    title: string;
    sector: string;
    location: string;
    volunteersRequired: number;
    assignedCount?: number;
    targetDate: string;
    leadCoordinator: string;
    status?: "Active" | "Upcoming" | "Completed";
  }) {
    return apiFetch("/volunteer-tasks", {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  async listPartnerAgreements(params: PageQuery = {}) {
    return apiFetch(`/partner-agreements${toQuery({ ...params })}`);
  },

  async createPartnerAgreement(data: {
    partnerName: string;
    partnerType: "Corporate CSR" | "Institutional NGO" | "Government / Semi-Gov" | "Philanthropic Trust";
    agreementRef: string;
    focusArea: string;
    committedGrant: number;
    signedDate: string;
    expiryDate: string;
    mouDocUrl?: string;
    status?: "Active" | "Under Renewal" | "Completed";
  }) {
    return apiFetch("/partner-agreements", {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  getAuditExportUrl(params: {
    actor?: string;
    action?: string;
    resourceType?: string;
    outcome?: string;
    severity?: string;
    startDate?: string;
    endDate?: string;
  } = {}) {
    const query = new URLSearchParams();
    if (params.actor) query.set("actor", params.actor);
    if (params.action) query.set("action", params.action);
    if (params.resourceType) query.set("resourceType", params.resourceType);
    if (params.outcome) query.set("outcome", params.outcome);
    if (params.severity) query.set("severity", params.severity);
    if (params.startDate) query.set("startDate", params.startDate);
    if (params.endDate) query.set("endDate", params.endDate);
    const q = query.toString() ? `?${query.toString()}` : "";
    return `${API_BASE_URL}/admin/audit-logs/export${q}`;
  },

  // ── Razorpay mode, webhook address and last message ──
  async getPaymentSetup() {
    const res = await fetch(`${API_BASE_URL}/admin/payment-setup`, { headers: getHeaders() });
    return res.json();
  },

  // ── Live Backend System Health ──
  async getHealth(): Promise<{
    status: string;
    service: string;
    database: string;
    services: {
      razorpayConfigured: boolean;
      emailConfigured: boolean;
      cloudStorageConfigured: boolean;
    };
    uptimeSeconds: number;
    timestamp: string;
  }> {
    const res = await fetch(`${API_BASE_URL}/health`);
    return res.json();
  },

  // ── Dashboard Overview Metrics (Cached: 60s) ──
  async getDashboardStats(options?: CacheOptions & { from?: string; to?: string }): Promise<{
    totalMembers: number;
    totalDonations: number;
    totalApplications: number;
    totalPatients: number;
    totalNews: number;
    totalMedia: number;
    totalCareers: number;
    totalPublications: number;
    totalStories: number;
    totalContacts: number;
    upcomingEvents: any[];
    recentNews: any[];
    settings: any;
    pendingMembership: number;
    pendingVolunteers: number;
    pendingPartners: number;
    pendingApplications?: number;
    /** Records created between options.from and options.to (only when both are given). */
    period: null | {
      from: string; to: string;
      members: number; donations: number; applications: number; volunteers: number;
      partners: number; news: number; contacts: number; programmeUpdates: number;
    };
  }> {
    const range = options?.from && options?.to ? `?from=${options.from}&to=${options.to}` : "";
    const cacheKey = `dashboard_stats${range}`;
    if (!options?.force) {
      const cached = apiCache.get<any>(cacheKey);
      if (cached) return cached;
    }

    try {
      // One request for the whole overview. (It used to be ~15 parallel requests; on the
      // serverless backend each could start its own instance with its own Mongo connections.)
      const json = await apiFetch(`/admin/dashboard-summary${range}`);
      if (!json?.success || !json.data) {
        throw new Error(json?.message || "Dashboard data request failed.");
      }
      const result = json.data;

      apiCache.set(cacheKey, result, 60 * 1000, "dashboard");
      return result;
    } catch (error) {
      console.error("getDashboardStats error:", error);
      throw error;
    }
  },

  // ── Programme Initiatives ──
  async listInitiatives(params: { sectorCode?: string; search?: string } & PageQuery = {}) {
    const q = toQuery({
      sectorCode: params.sectorCode && params.sectorCode !== "all" ? params.sectorCode : undefined,
      search: params.search,
      page: params.page,
      limit: params.limit,
    });
    return apiFetch(`/programmes/initiatives${q}`);
  },

  async createInitiative(data: {
    title: string;
    sector: string;
    sectorCode: string;
    targetBeneficiaries: number;
    allocatedBudget: number;
    leadOfficer: string;
  }) {
    return apiFetch("/programmes/initiatives", {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  async updateInitiative(id: string, data: Record<string, unknown>) {
    return apiFetch(`/programmes/initiatives/${id}`, { method: "PUT", body: JSON.stringify(data) });
  },

  async listInitiativeUpdates(initiativeId: string) {
    return apiFetch(`/programmes/initiatives/${initiativeId}/updates`);
  },

  async listProgrammeUpdates(status = "submitted") {
    return apiFetch(`/programmes/updates?status=${encodeURIComponent(status)}`);
  },

  async createProgrammeUpdate(initiativeId: string, data: Record<string, unknown>) {
    return apiFetch(`/programmes/initiatives/${initiativeId}/updates`, { method: "POST", body: JSON.stringify(data) });
  },

  async editProgrammeUpdate(updateId: string, data: Record<string, unknown>) {
    return apiFetch(`/programmes/updates/${updateId}`, { method: "PUT", body: JSON.stringify(data) });
  },

  async submitProgrammeUpdate(updateId: string) {
    return apiFetch(`/programmes/updates/${updateId}/submit`, { method: "POST", body: "{}" });
  },

  async reviewProgrammeUpdate(updateId: string, action: "approve" | "reject", comments?: string) {
    return apiFetch(`/programmes/updates/${updateId}/review`, {
      method: "POST",
      body: JSON.stringify({ action, comments }),
    });
  },

  // ── Website & CMS dashboard ──
  async getCmsSummary(options?: CacheOptions) {
    const cacheKey = "cms_summary";
    if (!options?.force) {
      const cached = apiCache.get<any>(cacheKey);
      if (cached) return cached;
    }
    const json = await apiFetch("/admin/cms-summary");
    if (json?.success) apiCache.set(cacheKey, json.data, 60 * 1000, "dashboard");
    return json?.data;
  },

  // ── Communications Broadcasts ──
  async listBroadcasts(params: PageQuery = {}) {
    return apiFetch(`/broadcasts${toQuery({ ...params })}`);
  },

  async createBroadcast(data: {
    title: string;
    message: string;
    link?: { url: string; label: string };
    audiences: string[];
    expectedRecipients: number;
  }) {
    return apiFetch("/broadcasts", {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  async getBroadcastAudiences(groups: string[]) {
    return apiFetch(`/broadcasts/audiences${toQuery({ groups: groups.join(",") })}`);
  },

  async sendTestBroadcast(data: { title: string; message: string; link?: { url: string; label: string } }) {
    return apiFetch("/broadcasts/test", { method: "POST", body: JSON.stringify(data) });
  },

  /** Sends the next part of a broadcast; call again while people are left. */
  async sendBroadcast(id: string, retryFailed = false) {
    return apiFetch(`/broadcasts/${id}/send`, { method: "POST", body: JSON.stringify({ retryFailed }) });
  },

  // ── Media CMS (Cached: 5 mins) ──
  async listMedia(
    category?: string,
    options?: CacheOptions,
    params: { search?: string; mediaType?: string } & PageQuery = {}
  ) {
    const q = toQuery({ category, ...params });
    const cacheKey = `media_list_${q}`;
    if (!options?.force) {
      const cached = apiCache.get(cacheKey);
      if (cached) return cached;
    }

    const url = `${API_BASE_URL}/media${q}`;
    const res = await fetch(url, { headers: getHeaders() });
    const data = await res.json();

    if (res.ok) {
      apiCache.set(cacheKey, data, 5 * 60 * 1000, "media");
    }
    return data;
  },

  async listAlbums(options?: CacheOptions) {
    const cacheKey = "media_albums_list";
    if (!options?.force) {
      const cached = apiCache.get(cacheKey);
      if (cached) return cached;
    }
    const res = await fetch(`${API_BASE_URL}/media/albums`, { headers: getHeaders() });
    const data = await res.json();
    if (res.ok) {
      apiCache.set(cacheKey, data, 5 * 60 * 1000, "media");
    }
    return data;
  },

  async uploadMedia(formData: FormData) {
    const picked = formData.get("file");
    if (picked instanceof File && picked.size > 0) {
      try {
        const fitted = await fitForUpload(picked);
        if (fitted !== picked) formData.set("file", fitted);
      } catch (err: any) {
        return { success: false, message: err.message };
      }
    }
    const res = await fetch(`${API_BASE_URL}/media`, {
      method: "POST",
      headers: getHeaders(true),
      body: formData,
    });
    const data = await res.json();
    if (res.ok) {
      apiCache.invalidateTag("media");
    }
    return data;
  },

  async uploadSingleFile(file: File): Promise<{ success: boolean; file?: { url: string }; message?: string }> {
    const fd = new FormData();
    try {
      fd.append("file", await fitForUpload(file));
    } catch (err: any) {
      return { success: false, message: err.message };
    }
    const res = await fetch(`${API_BASE_URL}/upload/single`, {
      method: "POST",
      headers: getHeaders(true),
      body: fd,
    });
    return res.json();
  },

  async deleteMedia(key: string) {
    const res = await fetch(`${API_BASE_URL}/media/${key}`, {
      method: "DELETE",
      headers: getHeaders(),
    });
    const data = await res.json();
    if (res.ok) {
      apiCache.invalidateTag("media");
    }
    return data;
  },

  async deleteAlbum(albumId: string) {
    const res = await fetch(`${API_BASE_URL}/media/albums/${albumId}`, {
      method: "DELETE",
      headers: getHeaders(),
    });
    const data = await res.json();
    if (res.ok) {
      apiCache.invalidateTag("media");
    }
    return data;
  },

  // ── News & Events CMS (Cached: 5 mins) ──
  async listNews(params?: { category?: string; search?: string; status?: string } & PageQuery, options?: CacheOptions) {
    const q = new URLSearchParams();
    if (params?.category && params.category !== "All") q.set("category", params.category);
    if (params?.status && params.status !== "all") q.set("status", params.status);
    if (params?.search) q.set("search", params.search);
    if (params?.page) q.set("page", String(params.page));
    if (params?.limit) q.set("limit", String(params.limit));

    const cacheKey = `news_list_${q.toString()}`;
    if (!options?.force) {
      const cached = apiCache.get(cacheKey);
      if (cached) return cached;
    }

    const res = await fetch(`${API_BASE_URL}/news?${q.toString()}`, { headers: getHeaders() });
    const data = await res.json();

    if (res.ok) {
      apiCache.set(cacheKey, data, 5 * 60 * 1000, "news");
    }
    return data;
  },

  async createNews(payload: any) {
    const res = await fetch(`${API_BASE_URL}/news`, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (res.ok) {
      apiCache.invalidateTag("news");
      apiCache.invalidateTag("dashboard");
    }
    return data;
  },

  async updateNews(id: string, payload: any) {
    const res = await fetch(`${API_BASE_URL}/news/${id}`, {
      method: "PUT",
      headers: getHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (res.ok) {
      apiCache.invalidateTag("news");
      apiCache.invalidateTag("dashboard");
    }
    return data;
  },

  /** Editorial workflow: submit, request_changes, reject, approve, publish, unpublish, archive, restore. */
  async newsWorkflow(id: string, action: string, extra: { note?: string; publishAt?: string } = {}) {
    const json = await apiFetch(`/news/${id}/workflow`, {
      method: "POST",
      body: JSON.stringify({ action, ...extra }),
    });
    apiCache.invalidateTag("news");
    apiCache.invalidateTag("dashboard");
    return json;
  },

  async listNewsVersions(id: string) {
    return apiFetch(`/news/${id}/versions`);
  },

  async deleteNews(id: string) {
    const res = await fetch(`${API_BASE_URL}/news/${id}`, {
      method: "DELETE",
      headers: getHeaders(),
    });
    const data = await res.json();
    if (res.ok) {
      apiCache.invalidateTag("news");
      apiCache.invalidateTag("dashboard");
    }
    return data;
  },

  // ── Patients CMS (Cached: 5 mins) ──
  /** A patient whose page is on the website now; asked without the sign-in, so drafts are left out. */
  async firstPublishedPatient(): Promise<string> {
    const res = await fetch(`${API_BASE_URL}/patients?page=1&limit=1`).then((r) => r.json()).catch(() => null);
    return res?.data?.[0]?.slug || "";
  },

  async listPatients(options?: CacheOptions, params: PageQuery = {}) {
    const q = toQuery({ ...params });
    const cacheKey = `patients_list_${q}`;
    if (!options?.force) {
      const cached = apiCache.get(cacheKey);
      if (cached) return cached;
    }

    const res = await fetch(`${API_BASE_URL}/patients${q}`, { headers: getHeaders() });
    const data = await res.json();

    if (res.ok) {
      apiCache.set(cacheKey, data, 5 * 60 * 1000, "patients");
    }
    return data;
  },

  /** Every case on record: open, closed and removed. Always read fresh. */
  async listPatientRecords(params: Record<string, string | number | undefined>) {
    const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => [k, String(v)]));
    return apiFetch(`/patients/records?${q}`);
  },

  async getPatientRecord(slug: string) {
    return apiFetch(`/patients/records/${encodeURIComponent(slug)}`);
  },

  /** close, close/withdraw, close/review, reopen or restore */
  async patientStep(slug: string, step: string, body: Record<string, unknown> = {}) {
    const res = await apiFetch(`/patients/${encodeURIComponent(slug)}/${step}`, { method: "POST", body: JSON.stringify(body) });
    if (res?.success) {
      apiCache.invalidateTag("patients");
      apiCache.invalidateTag("dashboard");
    }
    return res;
  },

  /** Medical papers and identity proofs go to private storage. */
  async uploadPatientDocument(file: File): Promise<{ success: boolean; file?: { url: string }; message?: string }> {
    const fd = new FormData();
    fd.append("folder", "islah/patients/confidential");
    fd.append("isPrivate", "true");
    try {
      fd.append("file", await fitForUpload(file));
    } catch (err: any) {
      return { success: false, message: err.message };
    }
    const res = await fetch(`${API_BASE_URL}/upload/single`, { method: "POST", headers: getHeaders(true), body: fd });
    return res.json();
  },

  async getImpactReport(params: Record<string, string>) {
    return apiFetch(`/programmes/reports/impact?${new URLSearchParams(params)}`);
  },

  /** Saves a file the backend makes, e.g. a list for Excel. */
  async downloadFile(path: string, name: string) {
    const res = await fetch(`${API_BASE_URL}${path}`, { headers: getHeaders() });
    if (!res.ok) throw new Error((await res.json().catch(() => null))?.message || "The file could not be prepared");
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  },

  async createPatient(payload: any) {
    const res = await fetch(`${API_BASE_URL}/patients`, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (res.ok) {
      apiCache.invalidateTag("patients");
      apiCache.invalidateTag("dashboard");
    }
    return data;
  },

  async updatePatient(slug: string, payload: any) {
    const res = await fetch(`${API_BASE_URL}/patients/${slug}`, {
      method: "PUT",
      headers: getHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (res.ok) {
      apiCache.invalidateTag("patients");
      apiCache.invalidateTag("dashboard");
    }
    return data;
  },

  /** Takes the case off the website; its record is kept. */
  async deletePatient(slug: string, reason = "") {
    const res = await fetch(`${API_BASE_URL}/patients/${slug}`, {
      method: "DELETE",
      headers: getHeaders(),
      body: JSON.stringify({ reason }),
    });
    const data = await res.json();
    if (res.ok) {
      apiCache.invalidateTag("patients");
      apiCache.invalidateTag("dashboard");
    }
    return data;
  },

  // ── Members Directory (Cached: 5 mins) ──
  async listMembers(params?: { category?: string; status?: string; search?: string } & PageQuery, options?: CacheOptions) {
    const q = new URLSearchParams();
    if (params?.category) q.set("category", params.category);
    if (params?.status) q.set("status", params.status);
    if (params?.search) q.set("search", params.search);
    if (params?.page) q.set("page", String(params.page));
    if (params?.limit) q.set("limit", String(params.limit));

    const cacheKey = `members_list_${q.toString()}`;
    if (!options?.force) {
      const cached = apiCache.get(cacheKey);
      if (cached) return cached;
    }

    const res = await fetch(`${API_BASE_URL}/members?${q.toString()}`, { headers: getHeaders() });
    const data = await res.json();

    if (res.ok) {
      apiCache.set(cacheKey, data, 5 * 60 * 1000, "members");
    }
    return data;
  },

  /** Removes a member's My Account password; they sign in with OTP and set a new one. */
  async clearMemberPassword(memberId: string) {
    const res = await fetch(`${API_BASE_URL}/members/${encodeURIComponent(memberId)}/password`, {
      method: "DELETE",
      headers: getHeaders(),
    });
    apiCache.invalidateTag("members");
    return res.json();
  },

  /** People on the website's community pages, including the ones staff have hidden. */
  async getCommunityDirectory() {
    const res = await fetch(`${API_BASE_URL}/community/directory`, { headers: getHeaders() });
    return res.json();
  },

  async setDirectoryHidden(id: string, hidden: boolean) {
    const res = await fetch(`${API_BASE_URL}/community/directory/${encodeURIComponent(id)}`, {
      method: "PUT",
      headers: getHeaders(),
      body: JSON.stringify({ hidden }),
    });
    apiCache.invalidateTag("settings");
    return res.json();
  },

  /** Everything one member gave: form answers, photo, address and files. */
  async getMemberDetails(memberId: string) {
    return apiFetch(`/members/${encodeURIComponent(memberId)}/details`);
  },

  async toggleMemberVisibility(memberId: string) {
    const res = await fetch(`${API_BASE_URL}/members/${encodeURIComponent(memberId)}/visibility`, {
      method: "PUT",
      headers: getHeaders(),
    });
    apiCache.invalidateTag("members");
    apiCache.invalidateTag("settings");
    return res.json();
  },

  // ── Inbound Applications (Cached: 3 mins) ──
  async listApplications(
    typeOrParams?: string | (ApplicationFilters & { type?: string; archived?: boolean } & PageQuery),
    options?: CacheOptions
  ) {
    const params = typeof typeOrParams === "string" ? { type: typeOrParams } : typeOrParams || {};
    const q = toQuery({ ...params });
    const cacheKey = `applications_list_${q}`;

    if (!options?.force) {
      const cached = apiCache.get(cacheKey);
      if (cached) return cached;
    }

    const res = await fetch(`${API_BASE_URL}/applications${q}`, { headers: getHeaders() });
    const data = await res.json();

    if (res.ok) {
      apiCache.set(cacheKey, data, 3 * 60 * 1000, "applications");
    }
    return data;
  },

  /** Counts by status and position for the filters, and the values each filter can take. */
  async getApplicationSummary(params: ApplicationFilters & { type?: string }, options?: CacheOptions): Promise<ApplicationSummary | null> {
    const q = toQuery({ ...params });
    const cacheKey = `applications_summary_${q}`;
    if (!options?.force) {
      const cached = apiCache.get<ApplicationSummary>(cacheKey);
      if (cached) return cached;
    }
    const res = await fetch(`${API_BASE_URL}/applications/summary${q}`, { headers: getHeaders() });
    const data = await res.json();
    if (!res.ok || !data.success) return null;
    apiCache.set(cacheKey, data.data, 3 * 60 * 1000, "applications");
    return data.data;
  },

  /** Every application that matches the filters, as a CSV file. */
  async exportApplications(params: ApplicationFilters & { type?: string; archived?: boolean }): Promise<Blob> {
    const res = await fetch(`${API_BASE_URL}/applications/export${toQuery({ ...params })}`, { headers: getHeaders() });
    if (!res.ok) throw new Error((await res.json().catch(() => null))?.message || "Could not download the applications");
    return res.blob();
  },

  async updateApplicationStatus(id: string, status: string) {
    const res = await fetch(`${API_BASE_URL}/applications/${id}/status`, {
      method: "PATCH",
      headers: getHeaders(),
      body: JSON.stringify({ status }),
    });
    const data = await res.json();
    if (res.ok) {
      apiCache.invalidateTag("applications");
      apiCache.invalidateTag("dashboard");
    }
    return data;
  },

  // ── Site Settings, Impact Stats & Helplines (Cached: 5 mins) ──
  async getSettings(options?: CacheOptions) {
    const cacheKey = "site_settings";
    if (!options?.force) {
      const cached = apiCache.get(cacheKey);
      if (cached) return cached;
    }
    const res = await fetch(`${API_BASE_URL}/settings`, { headers: getHeaders() });
    const data = await res.json();
    if (res.ok) {
      apiCache.set(cacheKey, data, 5 * 60 * 1000, "settings");
    }
    return data;
  },

  /** Settings of one category as a key → data map (e.g. "policies", which the full list leaves out). */
  async getSettingsCategory(category: string): Promise<Record<string, any>> {
    const res = await fetch(`${API_BASE_URL}/settings?category=${encodeURIComponent(category)}&t=${Date.now()}`, {
      headers: getHeaders(),
    });
    const data = await res.json();
    if (!res.ok || !data?.success) throw new Error(data?.message || "Could not load settings");
    return data.all || {};
  },

  /** Everything saved in a language for the website's texts, approved or not. */
  async getTranslations(lang: string): Promise<Array<{ source: string; text: string; status: "draft" | "reviewed" }>> {
    const res = await fetch(`${API_BASE_URL}/translations/${lang}/all`, { headers: getHeaders() });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.success) throw new Error(data?.message || "Could not load the translations");
    return data.data;
  },

  async saveTranslations(lang: string, entries: Array<{ source: string; text: string; status: string }>) {
    const res = await fetch(`${API_BASE_URL}/translations/${lang}`, { method: "PUT", headers: getHeaders(), body: JSON.stringify({ entries }) });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.success) throw new Error(data?.message || "Could not save the translations");
    return data;
  },

  /** Staff's English of a form filled in another language. */
  async saveEnglishTranslation(kind: "application" | "contact" | "member" | "donation", id: string, text: string, name?: string) {
    const res = await fetch(`${API_BASE_URL}/translations/records/${kind}/${id}`, { method: "PUT", headers: getHeaders(), body: JSON.stringify({ text, name }) });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.success) throw new Error(data?.message || "Could not save the translation");
    apiCache.clear();
    return data;
  },

  async updateSetting(key: string, data: Record<string, any>, category?: string) {
    const res = await fetch(`${API_BASE_URL}/settings/${key}`, {
      method: "PUT",
      headers: getHeaders(),
      body: JSON.stringify(category ? { data, category } : { data }),
    });
    const resData = await res.json();
    if (res.ok) {
      apiCache.invalidateTag("settings");
      // The same detail kept in other places changed with it.
      if (resData.linked?.length) toast.info(`Also updated: ${resData.linked.join(", ")}.`, { duration: 8000 });
    }
    return resData;
  },

  // ── Careers & Job Openings ──
  async listCareers(params: { page?: number; limit?: number; view?: "active" | "deactivated" | "archived" } = {}, options?: CacheOptions) {
    const query = new URLSearchParams();
    if (params.view) query.set("view", params.view);
    if (params.page) query.set("page", String(params.page));
    if (params.limit) query.set("limit", String(params.limit));

    const q = query.toString() ? `?${query.toString()}` : "";
    const cacheKey = `careers_${q}`;

    if (!options?.force) {
      const cached = apiCache.get(cacheKey);
      if (cached) return cached;
    }

    const res = await fetch(`${API_BASE_URL}/careers${q}`, { headers: getHeaders() });
    const data = await res.json();
    if (res.ok) {
      apiCache.set(cacheKey, data, 3 * 60 * 1000, "careers");
    }
    return data;
  },

  async createCareer(body: Record<string, any>) {
    const res = await fetch(`${API_BASE_URL}/careers`, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (res.ok) {
      apiCache.invalidateTag("careers");
    }
    return data;
  },

  async updateCareer(id: string, body: Record<string, any>) {
    const res = await fetch(`${API_BASE_URL}/careers/${id}`, {
      method: "PUT",
      headers: getHeaders(),
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (res.ok) {
      apiCache.invalidateTag("careers");
    }
    return data;
  },

  async deleteCareer(id: string) {
    const res = await fetch(`${API_BASE_URL}/careers/${id}`, {
      method: "DELETE",
      headers: getHeaders(),
    });
    const data = await res.json();
    if (res.ok) {
      apiCache.invalidateTag("careers");
    }
    return data;
  },

  // ── Publications & Research ──
  async listPublications(params: { page?: number; limit?: number; type?: string; search?: string; approvalStatus?: "pending" | "approved" } = {}, options?: CacheOptions) {
    const query = new URLSearchParams();
    if (params.approvalStatus) query.set("approvalStatus", params.approvalStatus);
    if (params.page) query.set("page", String(params.page));
    if (params.limit) query.set("limit", String(params.limit));
    if (params.type) query.set("type", params.type);
    if (params.search) query.set("search", params.search);
    // Staff see private and pending documents too.
    query.set("all", "true");

    const q = query.toString() ? `?${query.toString()}` : "";
    const cacheKey = `publications_${q}`;

    if (!options?.force) {
      const cached = apiCache.get(cacheKey);
      if (cached) return cached;
    }

    const res = await fetch(`${API_BASE_URL}/publications${q}`, { headers: getHeaders() });
    const data = await res.json();
    if (res.ok) {
      apiCache.set(cacheKey, data, 3 * 60 * 1000, "publications");
    }
    return data;
  },

  async createPublication(body: Record<string, any>) {
    const res = await fetch(`${API_BASE_URL}/publications`, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (res.ok) {
      apiCache.invalidateTag("publications");
    }
    return data;
  },

  async updatePublication(id: string, body: Record<string, any>) {
    const res = await fetch(`${API_BASE_URL}/publications/${id}`, {
      method: "PUT",
      headers: getHeaders(),
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (res.ok) {
      apiCache.invalidateTag("publications");
    }
    return data;
  },

  async setPublicationApproval(id: string, approve: boolean) {
    const json = await apiFetch(`/publications/${id}/approval`, {
      method: "POST",
      body: JSON.stringify({ approve }),
    });
    apiCache.invalidateTag("publications");
    return json;
  },

  async deletePublication(id: string) {
    const res = await fetch(`${API_BASE_URL}/publications/${id}`, {
      method: "DELETE",
      headers: getHeaders(),
    });
    const data = await res.json();
    if (res.ok) {
      apiCache.invalidateTag("publications");
    }
    return data;
  },

  // ── Success Stories ──
  async listStories(params: { page?: number; limit?: number; category?: string; search?: string } = {}, options?: CacheOptions) {
    const query = new URLSearchParams();
    if (params.page) query.set("page", String(params.page));
    if (params.limit) query.set("limit", String(params.limit));
    if (params.category) query.set("category", params.category);
    if (params.search) query.set("search", params.search);

    const q = query.toString() ? `?${query.toString()}` : "";
    const cacheKey = `stories_${q}`;

    if (!options?.force) {
      const cached = apiCache.get(cacheKey);
      if (cached) return cached;
    }

    const res = await fetch(`${API_BASE_URL}/stories${q}`, { headers: getHeaders() });
    const data = await res.json();
    if (res.ok) {
      apiCache.set(cacheKey, data, 3 * 60 * 1000, "stories");
    }
    return data;
  },

  async createStory(body: Record<string, any>) {
    const res = await fetch(`${API_BASE_URL}/stories`, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (res.ok) {
      apiCache.invalidateTag("stories");
    }
    return data;
  },

  async updateStory(id: string, body: Record<string, any>) {
    const res = await fetch(`${API_BASE_URL}/stories/${id}`, {
      method: "PUT",
      headers: getHeaders(),
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (res.ok) {
      apiCache.invalidateTag("stories");
    }
    return data;
  },

  async deleteStory(id: string) {
    const res = await fetch(`${API_BASE_URL}/stories/${id}`, {
      method: "DELETE",
      headers: getHeaders(),
    });
    const data = await res.json();
    if (res.ok) {
      apiCache.invalidateTag("stories");
    }
    return data;
  },


  // ── Inbound Contact Inquiries ──
  async listContacts(
    params: { page?: number; limit?: number; status?: string; search?: string; archived?: boolean } = {},
    options?: CacheOptions
  ) {
    const q = toQuery({ ...params });
    const cacheKey = `contacts_${q}`;

    if (!options?.force) {
      const cached = apiCache.get(cacheKey);
      if (cached) return cached;
    }

    const res = await fetch(`${API_BASE_URL}/contact${q}`, { headers: getHeaders() });
    const data = await res.json();
    if (res.ok) {
      apiCache.set(cacheKey, data, 2 * 60 * 1000, "contacts");
    }
    return data;
  },

  async updateContactStatus(id: string, status: string) {
    const res = await fetch(`${API_BASE_URL}/contact/${id}/status`, {
      method: "PATCH",
      headers: getHeaders(),
      body: JSON.stringify({ status }),
    });
    const data = await res.json();
    if (res.ok) {
      apiCache.invalidateTag("contacts");
    }
    return data;
  },

  // ── Access Requests & Elevation ──
  async createAccessRequest(data: {
    requestedResource: string;
    requestedPermission: string;
    moduleName?: string;
    reason?: string;
    accessType?: "read_only" | "full";
  }) {
    return apiFetch("/admin/access-requests", {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  async listAccessRequests(params: { status?: string } & PageQuery = {}) {
    return apiFetch(`/admin/access-requests${toQuery({ ...params })}`);
  },

  async approveAccessRequest(id: string, reviewNote?: string) {
    return apiFetch(`/admin/access-requests/${id}/approve`, {
      method: "POST",
      body: JSON.stringify({ reviewNote }),
    });
  },

  async rejectAccessRequest(id: string, reviewNote?: string) {
    return apiFetch(`/admin/access-requests/${id}/reject`, {
      method: "POST",
      body: JSON.stringify({ reviewNote }),
    });
  },
};
