import { createFileRoute } from "@tanstack/react-router";

import { seo } from "@/lib/seo";
import { HelpPage } from "@/pages/InfoPages";

export const Route = createFileRoute("/support")({
  head: (ctx) => seo(ctx, { title: "Help & Support · Zomi Translator" }),
  component: HelpPage,
});
