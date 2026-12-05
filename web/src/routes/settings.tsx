import { createFileRoute } from "@tanstack/react-router";

import { seo } from "@/lib/seo";
import Settings from "@/pages/Settings";

export const Route = createFileRoute("/settings")({
  head: (ctx) => seo(ctx, { title: "Settings · Zomi Translator" }),
  component: Settings,
});
