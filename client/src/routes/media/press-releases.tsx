import { createFileRoute } from "@tanstack/react-router";
import { NewsEventsPage } from "@/Pages/Media/NewsEventsPage";

const view = {
  category: "Press Releases",
  title: "Press Releases",
  description: "Official statements, public notices and partnership announcements from Islah Welfare Foundation.",
};

export const Route = createFileRoute("/media/press-releases")({
  head: () => ({
    meta: [
      { title: "Press Releases & Official Announcements | Islah Welfare Foundation" },
      {
        name: "description",
        content:
          "Official press statements, public notices, partnership announcements, and media releases from Islah Welfare Foundation.",
      },
    ],
  }),
  component: () => <NewsEventsPage view={view} />,
});
