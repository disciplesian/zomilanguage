import { createFileRoute } from "@tanstack/react-router";

import Admin from "@/pages/Admin";

export const Route = createFileRoute("/admin")({
  head: () => ({ meta: [{ title: "Admin · Zomi Translator" }, { name: "robots", content: "noindex" }] }),
  // Staff-only and signed-in: rendered in the browser.
  ssr: false,
  component: Admin,
});
