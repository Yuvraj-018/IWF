import { createFileRoute } from "@tanstack/react-router";
import MemberAccountPage from "@/Pages/MemberAccountPage";

export const Route = createFileRoute("/my-account")({
  head: () => ({
    meta: [
      { title: "Login — My Account | Islah Welfare Foundation" },
      {
        name: "description",
        content:
          "Sign in with your mobile number to see your membership, donations and receipts.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: MemberAccountPage,
});
