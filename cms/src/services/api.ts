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
  async getDashboardStats(options?: CacheOptions): Promise<{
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
  }> {
    const cacheKey = "dashboard_stats";
    if (!options?.force) {
      const cached = apiCache.get<any>(cacheKey);
      if (cached) return cached;
    }

    try {
      const getDashboardJson = async (path: string) => {
        const response = await fetch(`${API_BASE_URL}${path}`, { headers: getHeaders() });
        if (!response.ok) {
          throw new Error(`Dashboard data request failed (${response.status}).`);
        }
        return response.json();
      };

      // Only totals are needed here, so ask each list for one row and read its pagination total.
      // (This used to download every collection in full on each dashboard load.)
      const [members, donations, applications, patients, news, media, careers, publications, stories, contact, settings, pendingMembers, volunteerApps, partnerApps, sponsorApps] =
        await Promise.all([
          getDashboardJson("/members?limit=1"),
          getDashboardJson("/donations?limit=1"),
          getDashboardJson("/applications?limit=1"),
          getDashboardJson("/patients?limit=1"),
          getDashboardJson("/news?limit=5"),
          getDashboardJson("/media?limit=1"),
          getDashboardJson("/careers?limit=1"),
          getDashboardJson("/publications?limit=1"),
          getDashboardJson("/stories?limit=1"),
          getDashboardJson("/contact?limit=1"),
          getDashboardJson("/settings"),
          getDashboardJson("/members?status=Pending&limit=1"),
          getDashboardJson("/applications?type=volunteer&archived=false&limit=1"),
          getDashboardJson("/applications?type=partner&archived=false&limit=1"),
          getDashboardJson("/applications?type=sponsor&archived=false&limit=1"),
        ]);

      const totalOf = (r: any): number =>
        Number(r?.pagination?.total ?? r?.total ?? r?.count ?? (Array.isArray(r?.data) ? r.data.length : 0)) || 0;

      const result = {
        totalMembers: totalOf(members),
        totalDonations: totalOf(donations),
        totalApplications: totalOf(applications),
        totalPatients: totalOf(patients),
        totalNews: totalOf(news),
        totalMedia: totalOf(media),
        totalCareers: totalOf(careers),
        totalPublications: totalOf(publications),
        totalStories: totalOf(stories),
        totalContacts: totalOf(contact),
        upcomingEvents: Array.isArray(news.upcomingEvents) ? news.upcomingEvents : [],
        recentNews: Array.isArray(news.data) ? news.data.slice(0, 5) : [],
        settings: settings.data || {},
        pendingMembership: totalOf(pendingMembers),
        pendingVolunteers: totalOf(volunteerApps),
        pendingPartners: totalOf(partnerApps) + totalOf(sponsorApps),
      };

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

  // ── Communications Broadcasts ──
  async listBroadcasts(params: PageQuery = {}) {
    return apiFetch(`/broadcasts${toQuery({ ...params })}`);
  },

  async createBroadcast(data: {
    title: string;
    targetAudience: string;
    recipientCount: number;
    channel: string;
    message: string;
  }) {
    return apiFetch("/broadcasts", {
      method: "POST",
      body: JSON.stringify(data),
    });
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
    fd.append("file", file);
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
  async listNews(params?: { category?: string; search?: string } & PageQuery, options?: CacheOptions) {
    const q = new URLSearchParams();
    if (params?.category && params.category !== "All") q.set("category", params.category);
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

  async deletePatient(slug: string) {
    const res = await fetch(`${API_BASE_URL}/patients/${slug}`, {
      method: "DELETE",
      headers: getHeaders(),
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
    typeOrParams?: string | ({ type?: string; status?: string; archived?: boolean; search?: string } & PageQuery),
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

  async updateSetting(key: string, data: Record<string, any>) {
    const res = await fetch(`${API_BASE_URL}/settings/${key}`, {
      method: "PUT",
      headers: getHeaders(),
      body: JSON.stringify({ data }),
    });
    const resData = await res.json();
    if (res.ok) {
      apiCache.invalidateTag("settings");
    }
    return resData;
  },

  // ── Careers & Job Openings ──
  async listCareers(params: { page?: number; limit?: number; all?: boolean; status?: string } = {}, options?: CacheOptions) {
    const query = new URLSearchParams();
    if (params.page) query.set("page", String(params.page));
    if (params.limit) query.set("limit", String(params.limit));
    if (params.all) query.set("all", "true");
    if (params.status) query.set("status", params.status);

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
  async listPublications(params: { page?: number; limit?: number; type?: string; search?: string } = {}, options?: CacheOptions) {
    const query = new URLSearchParams();
    if (params.page) query.set("page", String(params.page));
    if (params.limit) query.set("limit", String(params.limit));
    if (params.type) query.set("type", params.type);
    if (params.search) query.set("search", params.search);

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

  // ── Tax Exemption (80G) Claims / Inbound Donations ──
  async listTaxExemptions(params: { page?: number; limit?: number; search?: string; taxExemption?: string } = {}, options?: CacheOptions) {
    const query = new URLSearchParams();
    if (params.taxExemption && params.taxExemption !== "all") {
      query.set("taxExemption", params.taxExemption);
    }
    if (params.page) query.set("page", String(params.page));
    if (params.limit) query.set("limit", String(params.limit || 50));
    if (params.search) query.set("search", params.search);

    const q = `?${query.toString()}`;
    const cacheKey = `tax_exemptions_${q}`;

    if (!options?.force) {
      const cached = apiCache.get(cacheKey);
      if (cached) return cached;
    }

    const res = await fetch(`${API_BASE_URL}/donations${q}`, { headers: getHeaders() });
    const data = await res.json();
    if (res.ok) {
      apiCache.set(cacheKey, data, 2 * 60 * 1000, "tax_exemptions");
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
