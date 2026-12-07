import { createFileRoute } from "@tanstack/react-router";

import { seo } from "@/lib/seo";
import Dictionary from "@/pages/Dictionary";

/** `?q=<word>` opens the dictionary already searching for that word. */
export type DictionarySearch = { q?: string };

export const Route = createFileRoute("/dictionary")({
  validateSearch: (search: Record<string, unknown>): DictionarySearch =>
    typeof search.q === "string" && search.q ? { q: search.q.slice(0, 80) } : {},
  head: (ctx) =>
    seo(ctx, {
      title: "Zomi Dictionary · Zomi Translator",
      description: "Search the free offline Zomi ⇄ English dictionary: meanings, examples and pronunciation.",
    }),
  component: Dictionary,
});
