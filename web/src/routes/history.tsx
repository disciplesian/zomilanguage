import { createFileRoute } from "@tanstack/react-router";

import { seo } from "@/lib/seo";
import HistoryPage from "@/pages/History";

export const Route = createFileRoute("/history")({
  head: (ctx) => seo(ctx, { title: "History · Zomi Translator" }),
  component: HistoryPage,
});
