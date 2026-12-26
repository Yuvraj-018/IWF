/**
 * Plain message for a Mongoose validation error (a missing or wrong field), or null for any other error.
 * Lets a CMS form say which field is wrong instead of "Internal server error".
 */
export function validationMessage(err: any): string | null {
  if (err?.name !== "ValidationError" || !err.errors) return null;
  const label = (path: string) => path.replace(/([A-Z])/g, " $1").toLowerCase();
  const problems = Object.values(err.errors as Record<string, any>).map((e) =>
    e.kind === "required" ? `${label(e.path)} is required` : `${label(e.path)} is not valid`
  );
  return `Please check the form: ${problems.join(", ")}.`;
}
