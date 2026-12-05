import { createFileRoute } from "@tanstack/react-router";

import { seo } from "@/lib/seo";
import PrivacyChoices from "@/pages/PrivacyChoices";

export const Route = createFileRoute("/privacy-choices")({
  head: (ctx) => seo(ctx, { title: "Privacy Choices · Zomi Translator" }),
  component: PrivacyChoices,
});
