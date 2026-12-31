import { createFileRoute, redirect } from "@tanstack/react-router";

/** An older address of the same page: old links keep working, and the page has one address to edit in the CMS. */
export const Route = createFileRoute("/programs/relief-and-rehabilitation/disaster-response")({
  beforeLoad: () => {
    throw redirect({ to: "/programs/relief-and-rehabilitation/emergency-disaster-response", replace: true });
  },
});
