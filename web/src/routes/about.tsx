import { createFileRoute } from "@tanstack/react-router";

import { seo } from "@/lib/seo";
import { AboutPage } from "@/pages/InfoPages";

export const Route = createFileRoute("/about")({
  head: (ctx) => seo(ctx, { title: "About · Zomi Translator" }),
  component: AboutPage,
});
