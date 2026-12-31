import { AgreementText, UpdatesText, type PolicyLink } from "@/components/forms/Agreement";
import { AGE_GROUPS, COUNTRIES, GENDERS } from "@/components/forms/formRules";
import type { FieldDef, SectionDef, Values } from "./ApplicationWizard";

type Cond = (v: Values) => boolean;

/** Under every mobile number: there is no separate WhatsApp box. */
export const WHATSAPP_HINT = "A WhatsApp number is best.";

/** Personal details block shared by individual applications. */
export function personalSection(opts: { ageGroups?: string[]; title?: string } = {}): SectionDef {
  return {
    title: opts.title ?? "Personal information",
    fields: [
      {
        key: "fullName",
        type: "text",
        variant: "name",
        label: "Full Name",
        required: true,
        span: 2,
        maxLength: 60,
        placeholder: "Your full name",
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
      {
        key: "ageGroup",
        type: "select",
        options: opts.ageGroups ?? AGE_GROUPS,
        label: "Age Group",
        required: true,
        placeholder: "Select age group",
      },
      {
        key: "gender",
        type: "select",
        options: GENDERS,
        label: "Gender",
        optional: true,
        placeholder: "Select",
      },
    ],
  };
}

/** Country, state and city. The full address is asked only where it goes on a receipt (donation, membership). */
export function locationSection(opts: { title?: string; visibleIf?: Cond } = {}): SectionDef {
  return {
    title: opts.title ?? "Location",
    columns: 3,
    visibleIf: opts.visibleIf,
    fields: [
      { key: "country", type: "select", options: COUNTRIES, label: "Country", required: true },
      {
        key: "state",
        type: "state",
        countryKey: "country",
        cityKey: "city",
        label: "State / Union Territory",
        required: true,
      },
      {
        key: "city",
        type: "city",
        stateKey: "state",
        countryKey: "country",
        label: "City / District",
        required: true,
      },
    ],
  };
}

export const locationInitial = (): Values => ({ country: "India" });

/** Answers to "How did you hear about ISLAH?" that name a person. */
export const NAMES_SOMEONE = /friend|family|referral|existing|colleague|volunteer|mentor/i;

/** One question. The box for a name opens only when a person told them. */
export function hearAboutFields(options: string[]): FieldDef[] {
  return [
    {
      key: "hearAbout",
      type: "select",
      options,
      label: "How did you hear about ISLAH?",
      optional: true,
      placeholder: "Select an option",
    },
    {
      key: "referral",
      type: "text",
      label: "Who told you?",
      optional: true,
      maxLength: 100,
      placeholder: "Their name",
      visibleIf: (v) => NAMES_SOMEONE.test(v.hearAbout || ""),
    },
  ];
}

export function recognitionField(
  question: string,
  options: { id: string; title: string; desc: string }[],
): FieldDef {
  return { key: "recognition", type: "cards", label: question, required: true, span: 3, options };
}

/** The one tick that every form asks for, and the separate, optional one for news. */
export function agreementSection(policy: PolicyLink, organisation?: Cond): SectionDef {
  const tick = (forOrganisation: boolean, visibleIf?: Cond): FieldDef => ({
    key: "declaration",
    type: "checkbox",
    label: "Agreement",
    required: true,
    span: 3,
    visibleIf,
    text: <AgreementText policies={[policy]} organisation={forOrganisation} />,
  });
  return {
    columns: 1,
    fields: [
      ...(organisation
        ? [tick(true, organisation), tick(false, (v) => !organisation(v))]
        : [tick(false)]),
      { key: "optUpdates", type: "checkbox", label: "Updates", span: 3, text: <UpdatesText /> },
    ],
  };
}

export const PREFERRED_DAYS = ["Monday to Friday", "Saturday", "Sunday", "Flexible"];
export const DOC_ACCEPT = "application/pdf,image/jpeg,image/png,.doc,.docx";
