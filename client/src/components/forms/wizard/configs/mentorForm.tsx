import { QUALIFICATIONS } from "@/components/forms/formRules";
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

export const mentorFormConfig: WizardConfig = {
  id: "mentor",
  applicationType: "mentor",
  refPrefix: "MEN",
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
        personalSection({ title: "Basic information" }),
        locationSection(),
        {
          title: "Professional background",
          fields: [
            {
              key: "qualification",
              type: "select",
              options: QUALIFICATIONS,
              label: "Highest Educational Qualification",
              required: true,
              placeholder: "Select qualification",
            },
            {
              key: "occupation",
              type: "text",
              label: "Current Occupation",
              optional: true,
              placeholder: "e.g. Professor, Software Engineer",
            },
            {
              key: "expertise",
              type: "text",
              label: "Your subject or field",
              required: true,
              placeholder: "e.g. Mathematics, law, software",
            },
            {
              key: "experienceYears",
              type: "select",
              label: "Years of Professional Experience",
              required: true,
              options: [
                "Less than 2 years",
                "2–5 years",
                "6–10 years",
                "11–15 years",
                "More than 15 years",
              ],
            },
            {
              key: "profileUrl",
              type: "text",
              inputType: "url",
              label: "LinkedIn / Portfolio / Profile",
              optional: true,
              placeholder: "https://",
            },
          ],
        },
      ],
    },
    {
      title: "Mentorship Details",
      sections: [
        {
          title: "Who would you like to mentor?",
          fields: [
            {
              key: "mentees",
              type: "chips",
              columns: 3,
              span: 2,
              label: "Mentee groups",
              required: true,
              options: [
                "School students",
                "College and university students",
                "Rural and first-generation learners",
                "Young professionals and job seekers",
                "Aspiring entrepreneurs and small-business owners",
                "Women seeking skills, confidence or livelihood opportunities",
                "Researchers and aspiring academics",
                "Community leaders and social-sector professionals",
                "Farmers and rural entrepreneurs",
                "Other groups",
              ],
            },
            {
              key: "otherMentees",
              type: "text",
              label: "Other Beneficiary Group",
              required: true,
              visibleIf: (v) => v.mentees?.includes("Other groups"),
            },
          ],
        },
        {
          title: "Mentorship sectors",
          desc: "Choose one or more areas, then what you can guide in.",
          columns: 1,
          fields: [
            {
              key: "sectors",
              type: "sectors",
              label: "Select your mentorship sectors",
              required: true,
            },
          ],
        },
        {
          title: "Availability & preferences",
          fields: [
            {
              key: "mode",
              type: "chips",
              columns: 3,
              options: ["Online / Remote", "On-site / In-person", "Hybrid"],
              label: "Preferred Mentorship Mode",
              required: true,
              span: 2,
            },
            {
              key: "location",
              type: "chips",
              columns: 3,
              options: [...SERVICE_LOCATIONS, "Remote / Flexible"],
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
              columns: 3,
              options: PREFERRED_DAYS,
              label: "Preferred Days",
              required: true,
              span: 2,
            },
            {
              key: "mentorshipType",
              type: "chips",
              columns: 3,
              span: 2,
              label: "Preferred Mentorship Type",
              required: true,
              options: [
                "One-to-one mentoring",
                "Group mentoring",
                "Workshops / Seminars",
                "Career talks and expert sessions",
                "Online knowledge sessions",
                "Project-based guidance",
                "Research / academic mentoring",
              ],
            },
            {
              key: "timeCommitment",
              type: "select",
              label: "Time You Can Give",
              required: true,
              options: [
                "1–2 hours per month",
                "3–5 hours per month",
                "6–10 hours per month",
                "More than 10 hours per month",
                "Flexible / To be discussed",
              ],
            },
          ],
        },
        {
          title: "Experience & motivation",
          fields: [
            {
              key: "prevExperience",
              type: "textarea",
              rows: 2,
              span: 2,
              label: "Your mentoring or teaching experience",
              optional: true,
              placeholder: "Who you helped and what you taught",
            },
            {
              key: "motivation",
              type: "textarea",
              rows: 3,
              span: 2,
              label: "Why would you like to become a mentor with ISLAH?",
              required: true,
              placeholder: "A few lines are enough",
              validate: (val) =>
                String(val).trim().length < 20 ? "Please write at least 20 characters." : undefined,
            },
          ],
        },
        {
          title: "Supporting documents",
          desc: "Both are optional.",
          fields: [
            {
              key: "cv",
              type: "file",
              isResume: true,
              accept: DOC_ACCEPT,
              label: "CV or certificates (one file)",
              optional: true,
            },
            {
              key: "photo",
              type: "file",
              accept: "image/jpeg,image/png,image/webp",
              imageOnly: true,
              label: "Professional Photograph",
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
              "Friend or colleague",
              "Educational institution",
              "Professional network",
              "Community organisation",
              "Existing ISLAH volunteer or mentor",
              "Event or programme",
              "Other",
            ]),
          ],
        },
        {
          title: "Mentor recognition",
          desc: "Recognition is optional and doesn't influence your application. Only your name and approved designation are covered — never your phone, email or address.",
          columns: 3,
          fields: [
            recognitionField("How would you like your mentorship contribution to be recognised?", [
              {
                id: "public",
                title: "Public Recognition",
                desc: "Display my name and mentoring area in the Volunteers & Mentors list.",
              },
              {
                id: "private",
                title: "Private Recognition",
                desc: "Don't display publicly. ISLAH may recognise me directly.",
              },
              {
                id: "anonymous",
                title: "Anonymous Contribution",
                desc: "I prefer not to be individually identified or recognised.",
              },
            ]),
          ],
        },
        agreementSection({ text: "Mentorship Policy & Code of Conduct", to: "/mentorship-policy" }),
      ],
    },
  ],
  success: {
    title: "Mentorship Application Received",
    body: "Thank you for your interest in mentoring with ISLAH. Our coordination team will review your application and aims to contact you within 7 working days regarding the next step. This is a target response time, not a guarantee of selection or placement.",
    nextSteps: [
      {
        title: "Application Review",
        desc: "We review your expertise, mentoring interests, experience and availability.",
      },
      {
        title: "Mentor Interaction",
        desc: "We may contact you for a brief discussion about your preferred contribution.",
      },
      {
        title: "Orientation & Alignment",
        desc: "Selected mentors receive orientation, responsibilities and safeguarding guidance.",
      },
      {
        title: "Begin Mentoring",
        desc: "Once matched and onboarded, mentor online, hybrid or in person.",
      },
    ],
  },
};
