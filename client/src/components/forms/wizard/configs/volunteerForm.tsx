import { SERVICE_LOCATIONS } from "@/content/sectorCatalogue";
import type { WizardConfig } from "../ApplicationWizard";
import {
  DOC_ACCEPT,
  PREFERRED_DAYS,
  agreementSection,
  hearAboutFields,
  locationInitial,
  locationSection,
  personalSection,
  recognitionField,
} from "../fieldKit";

export const volunteerFormConfig: WizardConfig = {
  id: "volunteer",
  applicationType: "volunteer",
  refPrefix: "VOL",
  initial: { ...locationInitial() },
  toPayload: (v) => ({
    fullName: v.fullName.trim(),
    email: v.email.trim(),
    phone: v.phone,
    countryCode: v.countryCode || "+91",
    city: v.city,
    state: v.state,
    message: v.motivation,
  }),
  steps: [
    {
      title: "About You",
      sections: [
        personalSection({
          ageGroups: ["Under 18", "18–24", "25–34", "35–44", "45–54", "55 and above"],
        }),
        locationSection(),
        {
          title: "Your work",
          fields: [
            {
              key: "occupation",
              type: "select",
              label: "Current Occupation",
              optional: true,
              placeholder: "Select occupation",
              options: [
                "Student",
                "Employed — Private Sector",
                "Employed — Government / Public Sector",
                "Self-employed / Entrepreneur",
                "Academic / Research Professional",
                "Retired",
                "Homemaker",
                "Not currently employed",
                "Other",
              ],
            },
          ],
        },
      ],
    },
    {
      title: "Interests & Availability",
      sections: [
        {
          title: "Areas of interest",
          desc: "Choose one or more areas, then what you would like to help with.",
          columns: 1,
          fields: [
            {
              key: "sectors",
              type: "sectors",
              label: "Which areas would you like to contribute to?",
              required: true,
              noReview: false,
            },
          ],
        },
        {
          title: "Skills & experience",
          fields: [
            {
              key: "skills",
              type: "chips",
              label: "Skills / Expertise",
              required: true,
              span: 2,
              columns: 3,
              options: [
                "Teaching and mentoring",
                "Healthcare / medical expertise",
                "Research and analysis",
                "Accounting and finance",
                "Legal knowledge",
                "Information technology / digital skills",
                "Graphic design and creative work",
                "Communication and social media",
                "Event management",
                "Community mobilisation",
                "Agriculture and rural development",
                "Project management and administration",
                "Fundraising and partnership development",
                "Other",
              ],
            },
            {
              key: "prevExperience",
              type: "textarea",
              rows: 2,
              span: 2,
              label: "Your experience",
              optional: true,
              placeholder: "Volunteering, work or skills that may help",
            },
          ],
        },
        {
          title: "Availability & preferences",
          fields: [
            {
              key: "mode",
              type: "pills",
              options: ["On-site / Field-based", "Online / Remote", "Hybrid"],
              label: "Preferred Volunteer Mode",
              required: true,
              span: 2,
            },
            {
              key: "location",
              type: "chips",
              options: [...SERVICE_LOCATIONS, "Flexible / Remote"],
              columns: 3,
              label: "Preferred Location",
              required: true,
              span: 2,
            },
            {
              key: "otherLocation",
              type: "text",
              label: "Other Preferred Location",
              required: true,
              visibleIf: (v) => v.location?.includes("Other location"),
            },
            {
              key: "days",
              type: "chips",
              options: PREFERRED_DAYS,
              label: "Preferred Days",
              required: true,
              span: 2,
              columns: 3,
            },
            {
              key: "timeCommitment",
              type: "select",
              label: "Time Commitment",
              required: true,
              options: [
                "1–2 hours per week",
                "3–5 hours per week",
                "6–10 hours per week",
                "More than 10 hours per week",
                "Occasional / event-based",
                "To be discussed",
              ],
            },
          ],
        },
        {
          title: "Motivation",
          fields: [
            {
              key: "motivation",
              type: "textarea",
              rows: 3,
              span: 2,
              label: "Why would you like to volunteer with ISLAH?",
              required: true,
              placeholder: "A few lines are enough",
              validate: (val) =>
                String(val).trim().length < 20 ? "Please write at least 20 characters." : undefined,
            },
          ],
        },
        {
          title: "Documents",
          desc: "Both are optional.",
          fields: [
            {
              key: "photo",
              type: "file",
              accept: "image/jpeg,image/png,image/webp",
              imageOnly: true,
              label: "Profile Photograph",
              optional: true,
            },
            {
              key: "supportingDoc",
              type: "file",
              isResume: true,
              accept: DOC_ACCEPT,
              label: "CV or certificates (one file)",
              optional: true,
            },
          ],
        },
      ],
    },
    {
      title: "Review & Submit",
      intro: "Check your details, then submit.",
      sections: [
        {
          title: "Additional information",
          fields: [
            ...hearAboutFields([
              "ISLAH website",
              "Social media",
              "Friend or family",
              "Educational institution",
              "Community organisation",
              "Volunteer / mentor referral",
              "Event or campaign",
              "Other",
            ]),
          ],
        },
        {
          title: "Volunteer recognition",
          desc: "Public recognition is optional and does not affect your application. Photos, profiles or stories are never published without separate permission.",
          columns: 3,
          fields: [
            recognitionField(
              "Would you like your name displayed on the ISLAH website as a volunteer?",
              [
                {
                  id: "public",
                  title: "Public Recognition",
                  desc: "Display my name and contribution area in the volunteer list.",
                },
                {
                  id: "private",
                  title: "Private Recognition",
                  desc: "Don't display my name. ISLAH may recognise me directly.",
                },
                {
                  id: "anonymous",
                  title: "Anonymous",
                  desc: "I prefer not to be publicly identified or recognised.",
                },
              ],
            ),
          ],
        },
        agreementSection({ text: "Volunteer Policy & Code of Conduct", to: "/volunteer-policy" }),
      ],
    },
  ],
  success: {
    title: "Volunteer Application Received",
    body: "Thank you for your interest in volunteering with ISLAH. Our coordination team will review your application and aims to contact you within 7 working days regarding the next step. This is a target response time, not a guarantee of selection or placement.",
    nextSteps: [
      {
        title: "Application Review",
        desc: "We review your interests, skills, experience and availability.",
      },
      {
        title: "Volunteer Interaction",
        desc: "Where needed, we contact you for a brief conversation or clarification.",
      },
      {
        title: "Orientation & Guidance",
        desc: "Selected applicants receive orientation, role information and guidance.",
      },
      {
        title: "Begin Your Journey",
        desc: "Start contributing online, hybrid or in the field after onboarding.",
      },
    ],
  },
};
