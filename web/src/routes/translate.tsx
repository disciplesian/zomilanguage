import { createFileRoute } from "@tanstack/react-router";

import { seo } from "@/lib/seo";
import Translate from "@/pages/Translate";

export const Route = createFileRoute("/translate")({
  head: (ctx) => seo(ctx, { title: "Translate · Zomi Translator" }),
  component: Translate,
});
