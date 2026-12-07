import { createFileRoute } from "@tanstack/react-router";

import { seo } from "@/lib/seo";
import ScanPage from "@/pages/Scan";

export const Route = createFileRoute("/scan")({
  head: (ctx) =>
    seo(ctx, {
      title: "Scan a photo · Zomi Translator",
      description: "Take or upload a photo of a sign, letter or label and translate it between Zomi and English.",
    }),
  component: ScanPage,
});
