import { createFileRoute } from "@tanstack/react-router";

import { seo } from "@/lib/seo";
import Translate, { validateTranslateSearch } from "@/pages/Translate";

export const Route = createFileRoute("/translate")({
  validateSearch: validateTranslateSearch,
  head: (ctx) => seo(ctx, { title: "Translate · Zomi Translator" }),
  component: Translate,
});
