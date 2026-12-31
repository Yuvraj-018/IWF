import { GENERAL_PROGRAMME_OPTIONS, SECTOR_PROGRAMMES } from "@/content/sectorCatalogue";
import type { Values, WizardConfig } from "../ApplicationWizard";
import {
  WHATSAPP_HINT,
  agreementSection,
  hearAboutFields,
  locationInitial,
  locationSection,
  recognitionField,
} from "../fieldKit";

const isIndividual = (v: Values) => v.sponsorType === "Individual Sponsor";
const isOrg = (v: Values) => Boolean(v.sponsorType) && !isIndividual(v);

/** Programme options follow the sectors chosen above. */
const programmeOptions = (v: Values) => [
  ...((v.sectors?.sectors as string[]) ?? []).flatMap((s) => SECTOR_PROGRAMMES[s] ?? []),
  ...GENERAL_PROGRAMME_OPTIONS,
];

export const sponsorFormConfig: WizardConfig = {
  id: "sponsor",
  applicationType: "sponsor",
  refPrefix: "SPO",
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
    message: v.objective,
  }),
  steps: [
    {
      title: "Sponsor Details",
      sections: [
        {
          title: "Sponsor type",
          fields: [
            {
              key: "sponsorType",
              type: "select",
              label: "How would you like to support ISLAH?",
              required: true,
              placeholder: "Select sponsor type",
              options: [
                "Individual Sponsor",
                "Company / Corporate",
                "CSR Foundation / CSR Initiative",
                "NGO / Institution",
                "Community Organisation",
                "Other",
              ],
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
              span: 2,
              maxLength: 60,
            },
            {
              key: "occupation",
              type: "text",
              label: "Occupation / Professional Designation",
              optional: true,
            },
            {
              key: "affiliation",
              type: "text",
              label: "Organisation / Professional Affiliation",
              optional: true,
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
              label: "Organisation / Institution Name",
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
        {
          title: "Contact details",
          visibleIf: (v) => Boolean(v.sponsorType),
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
              required: true,
              visibleIf: isOrg,
            },
            {
              key: "phone",
              type: "phone",
              codeKey: "countryCode",
              label: "Mobile Number",
              required: true,
              hint: WHATSAPP_HINT,
            },
            {
              key: "email",
              type: "text",
              inputType: "email",
              label: "Email Address",
              required: true,
              placeholder: "name@example.com",
            },
          ],
        },
        locationSection({ visibleIf: (v) => Boolean(v.sponsorType) }),
      ],
    },
    {
      title: "Sponsorship Interest",
      sections: [
        {
          title: "Areas & programmes",
          desc: "Choose the areas you would like to support. The programmes change to match.",
          columns: 1,
          fields: [
            {
              key: "sectors",
              type: "sectors",
              label: "Which areas would you like to support?",
              required: true,
            },
            {
              key: "programmes",
              type: "chips",
              columns: 2,
              label: "Preferred Programme / Initiative",
              optional: true,
              options: programmeOptions,
            },
          ],
        },
        {
          title: "Contribution",
          fields: [
            {
              key: "estimate",
              type: "select",
              label: "How much would you like to give?",
              optional: true,
              placeholder: "Select a range",
              options: [
                "Below ₹5,000",
                "₹5,000 – ₹25,000",
                "₹25,001 – ₹50,000",
                "₹50,001 – ₹1,00,000",
                "₹1,00,001 and above",
                "Sponsorship of a complete programme / project",
                "Prefer to discuss",
              ],
            },
            {
              key: "contributionType",
              type: "select",
              label: "What would you like to give?",
              optional: true,
              placeholder: "Select",
              options: [
                "Monetary Contribution",
                "Goods / Materials / Equipment",
                "Professional Services / Expertise",
                "Combination of Financial and Non-Financial Support",
                "To Be Discussed",
              ],
            },
            {
              key: "duration",
              type: "select",
              label: "For how long?",
              required: true,
              options: [
                "One-Time Sponsorship",
                "Monthly Sponsorship",
                "Quarterly Sponsorship",
                "Annual Sponsorship",
                "Multi-Year Sponsorship",
                "Linked to a Specific Programme / Project",
                "Prefer to Discuss",
              ],
            },
          ],
        },
        {
          title: "Purpose",
          desc: "Nothing here is a commitment. We agree on the details together later.",
          fields: [
            {
              key: "objective",
              type: "textarea",
              rows: 3,
              span: 2,
              label: "What would you like your sponsorship to do?",
              required: true,
              placeholder: "Who it should help and how. A few lines are enough",
              validate: (val) =>
                String(val).trim().length < 20 ? "Please write at least 20 characters." : undefined,
            },
            {
              key: "targetArea",
              type: "text",
              span: 2,
              label: "Where should it help?",
              optional: true,
              placeholder: "Village / Block / District / State",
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
              "Existing ISLAH Supporter or Partner",
              "Event / Workshop / Community Programme",
              "Corporate / Institutional Network",
              "Other",
            ]),
          ],
        },
        {
          title: "Sponsor recognition",
          desc: "Recognition applies only once a sponsorship is confirmed, and does not imply endorsement of any product or service.",
          columns: 3,
          fields: [
            recognitionField(
              "Would you like ISLAH to recognise your sponsorship publicly once confirmed?",
              [
                {
                  id: "public",
                  title: "Public Recognition",
                  desc: "Show my name, or my organisation's name and website, in the sponsor list.",
                },
                {
                  id: "private",
                  title: "Private Recognition",
                  desc: "Keep my sponsorship private.",
                },
                {
                  id: "anonymous",
                  title: "Anonymous Recognition",
                  desc: "Recognise the sponsorship without disclosing my identity.",
                },
              ],
            ),
          ],
        },
        agreementSection(
          { text: "Sponsorship Policy & Code of Conduct", to: "/sponsorship-policy" },
          isOrg,
        ),
      ],
    },
  ],
  success: {
    title: "Sponsorship Application Received",
    body: "Thank you for your interest in supporting ISLAH. This is an enquiry, not a payment or a confirmed sponsorship. Our coordination team aims to contact you within 7 working days about suitable opportunities and next steps.",
    nextSteps: [
      {
        title: "Review",
        desc: "We review your interests, proposed contribution and preferred programme.",
      },
      {
        title: "Connect & Align",
        desc: "We clarify details and identify a suitable programme or initiative.",
      },
      {
        title: "Confirm",
        desc: "Scope, contribution, responsibilities and terms are mutually agreed.",
      },
      {
        title: "Support & Report",
        desc: "Your contribution supports the initiative, with agreed updates and documentation.",
      },
    ],
  },
};
