import { createFileRoute } from "@tanstack/react-router";

import { seo } from "@/lib/seo";
import LearnPage from "@/pages/Learn";

export const Route = createFileRoute("/learn")({
  head: (ctx) => seo(ctx, { title: "Learn · Zomi Translator" }),
  component: LearnPage,
});
