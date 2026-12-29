import { apiRequest } from "./apiClient";
import { memberHeaders } from "./memberService";

export type ApplicationType =
  | "volunteer"
  | "sponsor"
  | "partner"
  | "mentor"
  | "career";

export interface ApplicationPayload {
  type: ApplicationType;
  fullName: string;
  email: string;
  phone: string;
  countryCode?: string;
  city?: string;
  state?: string;
  organization?: string;
  selectedSectors?: string[];
  subclassifications?: string[];
  message?: string;
  turnstileToken?: string;
  /** The applicant confirmed that the name already registered with this mobile number or email is theirs. */
  confirmAccountName?: boolean;
  /** Uploaded résumé / supporting document URL (career and role applications). */
  resumeUrl?: string;
  formData?: Record<string, any>;
}

export interface ApplicationResponse {
  success: boolean;
  message: string;
  applicationId: string;
  id: string;
}

/**
 * Submit an application (Volunteer, Partner, Sponsor, Mentor, Career)
 */
export async function submitApplication(
  payload: ApplicationPayload
): Promise<ApplicationResponse> {
  return apiRequest<ApplicationResponse>("/applications", {
    method: "POST",
    headers: memberHeaders(),
    body: JSON.stringify(payload),
  });
}
