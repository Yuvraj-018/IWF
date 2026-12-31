import { createFileRoute, redirect } from "@tanstack/react-router";

/** An older address of the same page: old links keep working, and the page has one address to edit in the CMS. */
export const Route = createFileRoute("/success-stories")({
  validateSearch: (search: Record<string, unknown>): { category?: string } => ({
    category: typeof search.category === "string" ? search.category : undefined,
  }),
  beforeLoad: ({ search }) => {
    throw redirect({ to: "/media/success-stories", search, replace: true });
  },
});
