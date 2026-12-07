/**
 * Indian PAN (Permanent Account Number): 10 characters, AAAAA9999A.
 *  - 1–3: letters (alphabetic series)
 *  - 4:   holder type — P individual, C company, F firm / LLP, H HUF, A AOP,
 *         B BOI, T trust, L local authority, J artificial juridical person, G government
 *  - 5:   letter (first letter of the surname / entity name)
 *  - 6–9: digits 0001–9999
 *  - 10:  check letter
 * Keep in sync with PAN_RE in client/src/components/forms/formRules.ts.
 */
export const PAN_REGEX = /^[A-Z]{3}[ABCFGHJLPT][A-Z](?!0000)[0-9]{4}[A-Z]$/;

export const isValidPan = (pan: unknown): boolean =>
  typeof pan === "string" && PAN_REGEX.test(pan.trim().toUpperCase());
