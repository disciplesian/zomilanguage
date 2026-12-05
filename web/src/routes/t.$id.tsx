import { createFileRoute } from "@tanstack/react-router";

import { seo } from "@/lib/seo";
import SharedTranslation from "@/pages/SharedTranslation";

export const Route = createFileRoute("/t/$id")({
  head: (ctx) => seo(ctx, { title: "Shared translation · Zomi Translator" }),
  component: SharedTranslation,
});
