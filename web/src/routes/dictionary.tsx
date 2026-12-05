import { createFileRoute } from "@tanstack/react-router";

import { seo } from "@/lib/seo";
import Dictionary from "@/pages/Dictionary";

export const Route = createFileRoute("/dictionary")({
  head: (ctx) =>
    seo(ctx, {
      title: "Zomi Dictionary · Zomi Translator",
      description: "Search the free offline Zomi ⇄ English dictionary: meanings, examples and pronunciation.",
    }),
  component: Dictionary,
});
