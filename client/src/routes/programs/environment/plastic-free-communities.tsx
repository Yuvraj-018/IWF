import { createFileRoute, redirect } from "@tanstack/react-router";

/** An older address of the same page: old links keep working, and the page has one address to edit in the CMS. */
export const Route = createFileRoute("/programs/environment/plastic-free-communities")({
  beforeLoad: () => {
    throw redirect({ to: "/programs/environment/green-village-clean-community", replace: true });
  },
});
