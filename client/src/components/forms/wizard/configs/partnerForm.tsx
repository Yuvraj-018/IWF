import type { Values, WizardConfig } from "../ApplicationWizard";
import {
  DOC_ACCEPT,
  WHATSAPP_HINT,
  agreementSection,
  hearAboutFields,
  locationInitial,
  locationSection,
  recognitionField,
} from "../fieldKit";

const isIndividual = (v: Values) => v.partnerType === "Individual";
const isOrg = (v: Values) => Boolean(v.partnerType) && v.partnerType !== "Individual";

const PARTNER_TYPES = [
  "Individual",
  "Company / Corporate",
  "CSR Foundation / CSR Initiative",
  "NGO / Civil Society Organisation",
  "Educational Institution",
  "University / Research Institution",
  "Government / Public Institution",
  "Professional Body",
  "Community Organisation",
  "Other",
];

export const partnerFormConfig: WizardConfig = {
  id: "partner",
  applicationType: "partner",
  refPrefix: "PAR",
  initial: { ...locationInitial() },
  forOrganisation: isOrg,
  toPayload: (v) => ({
    fullName: (isIndividual(v) ? v.fullName : v.contactName).trim(),
    email: v.email.trim(),
    phone: v.phone,
    countryCode: v.countryCode || "+91",
    city: v.city,
    state: v.state,
    organization: isIndividual(v) ? v.affiliation : v.orgName,
    message: v.contributionDetail,
  }),
  steps: [
    {
      title: "Partner Details",
      sections: [
        {
          title: "Partner category",
          fields: [
            {
              key: "partnerType",
              type: "select",
              options: PARTNER_TYPES,
              label: "What type of partner are you applying as?",
              required: true,
              placeholder: "Select partner type",
            },
          ],
        },
        {
          title: "Your details",
          visibleIf: isIndividual,
          fields: [
            {
              key: "fullName",
              type: "text",
              variant: "name",
              label: "Full Name",
              required: true,
              maxLength: 60,
            },
            {
              key: "designation",
              type: "text",
              label: "Professional Designation / Occupation",
              optional: true,
            },
            {
              key: "affiliation",
              type: "text",
              label: "Organisation / Affiliation",
              optional: true,
            },
            {
              key: "profileUrl",
              type: "text",
              inputType: "url",
              label: "Website / Professional Profile",
              optional: true,
              placeholder: "https://",
            },
          ],
        },
        {
          title: "Organisation details",
          visibleIf: isOrg,
          fields: [
            {
              key: "orgName",
              type: "text",
              label: "Legal Name of Organisation",
              required: true,
              span: 2,
              maxLength: 120,
            },
            {
              key: "orgType",
              type: "select",
              label: "Organisation Type",
              required: true,
              options: [
                "Private Limited Company",
                "Public Limited Company",
                "LLP / Partnership",
                "Trust",
                "Society",
                "Section 8 Company",
                "Government Body",
                "Educational Institution",
                "Other",
              ],
            },
            {
              key: "orgWebsite",
              type: "text",
              inputType: "url",
              label: "Official Website",
              optional: true,
              placeholder: "https://",
            },
          ],
        },
        locationSection({ visibleIf: (v) => Boolean(v.partnerType) }),
        {
          title: "Contact details",
          visibleIf: (v) => Boolean(v.partnerType),
          fields: [
            {
              key: "contactName",
              type: "text",
              variant: "name",
              label: "Contact Person's Full Name",
              required: true,
              visibleIf: isOrg,
              maxLength: 60,
            },
            {
              key: "contactRole",
              type: "text",
              label: "Designation / Role",
              required: isOrg,
              optional: false,
              visibleIf: isOrg,
            },
            {
              key: "email",
              type: "text",
              inputType: "email",
              label: "Email Address",
              required: true,
              placeholder: "name@example.com",
            },
            {
              key: "phone",
              type: "phone",
              codeKey: "countryCode",
              label: "Mobile Number",
              required: true,
              hint: WHATSAPP_HINT,
            },
          ],
        },
      ],
    },
    {
      title: "Partnership Proposal",
      sections: [
        {
          title: "Areas of interest",
          desc: "Which areas of ISLAH's work are you interested in supporting?",
          columns: 1,
          fields: [{ key: "sectors", type: "sectors", label: "Areas of interest", required: true }],
        },
        {
          title: "Type of partnership & contribution",
          fields: [
            {
              key: "partnershipTypes",
              type: "chips",
              columns: 3,
              span: 2,
              label: "What type of partnership are you interested in?",
              required: true,
              options: [
                "CSR Partnership",
                "Programme / Project Partnership",
                "Institutional Collaboration",
                "Knowledge & Research Partnership",
                "Technical / Professional Partnership",
                "Infrastructure / Equipment / Resource Support",
                "Training & Capacity-Building Partnership",
                "Joint Community Initiative",
                "Networking / Strategic Alliance",
                "Other — prefer to discuss",
              ],
            },
            {
              key: "contributions",
              type: "chips",
              columns: 3,
              span: 2,
              label: "What would you like to contribute?",
              required: true,
              options: [
                "Financial Support / Programme Funding",
                "Technical or Professional Expertise",
                "Technology / Digital Solutions",
                "Training / Capacity Building",
                "Infrastructure / Equipment / Materials",
                "Knowledge / Research / Publications",
                "Volunteers / Human Resources",
                "Networks / Institutional Linkages",
                "Community Outreach / Field Support",
                "Other — prefer to discuss",
              ],
            },
            {
              key: "contributionDetail",
              type: "textarea",
              rows: 3,
              span: 2,
              label: "How would you like to work with ISLAH?",
              required: true,
              placeholder: "What you can offer and what you would like to do together",
              validate: (val) =>
                String(val).trim().length < 20 ? "Please write at least 20 characters." : undefined,
            },
            {
              key: "proposedLocation",
              type: "text",
              span: 2,
              label: "Where would you like to work?",
              optional: true,
              placeholder: "Village / Block / District / State",
            },
          ],
        },
        {
          title: "Supporting document",
          desc: "Optional. One file up to 4 MB: a profile, registration or letter.",
          columns: 1,
          fields: [
            {
              key: "docProfile",
              type: "file",
              accept: DOC_ACCEPT,
              label: "Upload one file",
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
              "ISLAH Website",
              "Social Media",
              "Referral / Personal Contact",
              "Existing ISLAH Partner",
              "Event / Workshop / Community Programme",
              "Institutional / Professional Network",
              "Other",
            ]),
          ],
        },
        {
          title: "Partner directory recognition",
          desc: "Your name is shown only after approval, and only if you choose so.",
          columns: 3,
          fields: [
            recognitionField(
              "Would you like ISLAH to display your name or organisation in its Partner Directory if approved?",
              [
                {
                  id: "public",
                  title: "Public Recognition",
                  desc: "Show my name, or my organisation's name and website, in the partner list.",
                },
                {
                  id: "private",
                  title: "Private Recognition",
                  desc: "Don't display my name or organisation publicly.",
                },
                {
                  id: "anonymous",
                  title: "Anonymous Recognition",
                  desc: "Any recognition will be non-identifying.",
                },
              ],
            ),
          ],
        },
        {
          title: "Your logo",
          visibleIf: (v) => isOrg(v) && v.recognition === "public",
          columns: 1,
          fields: [
            {
              key: "logoConsent",
              type: "checkbox",
              label: "Logo may be shown",
              text: "ISLAH may show our logo on its website. (Optional)",
            },
            {
              key: "logoFile",
              type: "file",
              accept: "image/png,image/jpeg,image/webp",
              imageOnly: true,
              label: "Organisation Logo",
              hint: "PNG, JPG or WebP, up to 4 MB.",
              required: true,
              visibleIf: (v) => Boolean(v.logoConsent),
            },
          ],
        },
        agreementSection(
          { text: "Partnership Policy & Code of Conduct", to: "/partnership-policy" },
          isOrg,
        ),
      ],
    },
  ],
  success: {
    title: "Partnership Application Received",
    body: "Thank you for your interest in collaborating with ISLAH. Our coordination team will review your application and aims to contact you within 7 working days regarding the next step. This is a target response time, not a guarantee of approval.",
    nextSteps: [
      { title: "Initial Review", desc: "We review your application and eligibility." },
      {
        title: "Discussion & Mapping",
        desc: "We understand your interests, resources and objectives.",
      },
      {
        title: "Partnership Concept",
        desc: "Together we identify a suitable collaboration opportunity.",
      },
      {
        title: "Agreement & Launch",
        desc: "Roles and terms are documented, then implementation begins.",
      },
    ],
  },
};
