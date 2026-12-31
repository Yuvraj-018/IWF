/** The look of every form box. Kept apart from formFields, which carries the list of districts. */
const BASE_INPUT =
  "w-full px-3.5 py-2.5 rounded-lg border bg-white text-sm text-slate-800 placeholder:text-zinc-500 outline-none transition focus:ring-2";

export function inputClass(hasError?: boolean) {
  return `${BASE_INPUT} ${
    hasError
      ? "border-red-400 focus:border-red-500 focus:ring-red-100"
      : "border-slate-300 focus:border-brand-orange focus:ring-brand-orange/15"
  }`;
}
