import { createFileRoute, redirect } from "@tanstack/react-router";

/** An older address of the same page: old links keep working, and the page has one address to edit in the CMS. */
export const Route = createFileRoute("/programs/education/erawin-public-school")({
  beforeLoad: () => {
    throw redirect({ to: "/programs/education/primary-school", replace: true });
  },
});
