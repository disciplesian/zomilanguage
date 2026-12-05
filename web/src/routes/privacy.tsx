import { createFileRoute } from "@tanstack/react-router";

import { seo } from "@/lib/seo";
import { PrivacyPage } from "@/pages/InfoPages";

export const Route = createFileRoute("/privacy")({
  head: (ctx) => seo(ctx, { title: "Privacy Policy · Zomi Translator" }),
  component: PrivacyPage,
});
