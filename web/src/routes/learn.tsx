import { createFileRoute } from "@tanstack/react-router";

import { seo } from "@/lib/seo";
import LearnPage from "@/pages/Learn";

/** `?topic=<id>` opens one phrasebook topic, so back, refresh and bookmarks keep it. */
export type LearnSearch = { topic?: string };

export const Route = createFileRoute("/learn")({
  validateSearch: (search: Record<string, unknown>): LearnSearch =>
    typeof search.topic === "string" && search.topic ? { topic: search.topic.slice(0, 40) } : {},
  head: (ctx) => seo(ctx, { title: "Learn · Zomi Translator" }),
  component: LearnPage,
});
