import { Fragment } from "react";
import { Link } from "@tanstack/react-router";
import { CheckboxRow } from "./formFields";

export interface PolicyLink {
  text: string;
  to: string;
}

export const PRIVACY: PolicyLink = { text: "Privacy Policy", to: "/privacy-policy" };

/** The words of the one tick every form asks for: the details are right, and the policies are agreed to. */
export function AgreementText({
  policies,
  organisation = false,
}: {
  policies: PolicyLink[];
  organisation?: boolean;
}) {
  const all = [...policies, PRIVACY];
  return (
    <>
      <span>
        {organisation
          ? "My details are correct and I may apply for this organisation. I agree to the"
          : "My details are correct. I agree to the"}
      </span>{" "}
      {all.map((p, i) => (
        <Fragment key={p.to}>
          {i > 0 &&
            (i === all.length - 1 ? (
              <>
                {" "}
                <span>and</span>{" "}
              </>
            ) : (
              ", "
            ))}
          <Link
            to={p.to}
            target="_blank"
            onClick={(e) => e.stopPropagation()}
            className="text-brand-orange font-semibold underline underline-offset-2"
          >
            {p.text}
          </Link>
        </Fragment>
      ))}
      .
    </>
  );
}

/** The tick itself, and the separate, optional one for news. */
export function AgreementTicks({
  agreed,
  onAgree,
  hasError,
  policies,
  organisation,
  updates,
  onUpdates,
}: {
  agreed: boolean;
  onAgree: (yes: boolean) => void;
  hasError?: boolean;
  policies: PolicyLink[];
  organisation?: boolean;
  updates: boolean;
  onUpdates: (yes: boolean) => void;
}) {
  return (
    <div className="space-y-0.5">
      <div id="field-declaration" className="scroll-mt-28">
        <CheckboxRow checked={agreed} onChange={onAgree} required hasError={hasError}>
          <AgreementText policies={policies} organisation={organisation} />
        </CheckboxRow>
      </div>
      <CheckboxRow checked={updates} onChange={onUpdates}>
        <UpdatesText />
      </CheckboxRow>
    </div>
  );
}

export const UpdatesText = () => (
  <span className="text-slate-600">Send me news and updates from ISLAH. (Optional)</span>
);
