import { createFileRoute } from "@tanstack/react-router";

import { seo } from "@/lib/seo";
import { TermsPage } from "@/pages/InfoPages";

export const Route = createFileRoute("/terms")({
  head: (ctx) => seo(ctx, { title: "Terms of Service · Zomi Translator" }),
  component: TermsPage,
});
