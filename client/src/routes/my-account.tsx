import { createFileRoute } from "@tanstack/react-router";
import MemberAccountPage from "@/Pages/MemberAccountPage";

export const Route = createFileRoute("/my-account")({
  head: () => ({
    meta: [
      { title: "Member Login — My Account | Islah Welfare Foundation" },
      {
        name: "description",
        content:
          "Members sign in with their membership ID and password (or an OTP) to see their card, renew, donate, download receipts and view their history.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: MemberAccountPage,
});
