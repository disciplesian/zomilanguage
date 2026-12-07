import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import AppErrorBoundary from "@/components/AppErrorBoundary";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/lib/auth";
import { warmUpDictionary } from "@/lib/dictionary";
import { HistorySyncer } from "@/lib/historySync";
import { installProblemReporting } from "@/lib/problems";
import { canonicalUrl, seo } from "@/lib/seo";
import { getSiteOrigin } from "@/lib/site.functions";
import NotFound from "@/pages/NotFound";
import { THEME_BOOT_SCRIPT } from "@/lib/appearance";

import appCss from "../index.css?url";
import themeCss from "../theme.css?url";

const SITE_TITLE = "Zomi Translator · Free Zomi ⇄ English translation";
const SITE_DESCRIPTION =
  "Free, instant Zomi ⇄ English translation with an offline Zomi dictionary. No sign-in needed. On iPhone, Android, and the web.";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  // Runs once on the server; later navigations reuse it. The static copy on zomitranslator.com has no server,
  // so a failed lookup simply leaves the canonical address out instead of breaking the page.
  loader: async () => {
    try {
      return { siteOrigin: await getSiteOrigin() };
    } catch {
      return { siteOrigin: null };
    }
  },
  staleTime: Infinity,
  // The site's defaults. A page's own head() replaces the tags it sets (seo() in src/lib/seo.ts). The canonical
  // address and og:url are written here for every page and never by a page.
  head: (ctx) => {
    const url = canonicalUrl(ctx);
    return {
      meta: [
        { charSet: "utf-8" },
        { name: "viewport", content: "width=device-width, initial-scale=1.0, viewport-fit=cover" },
        { name: "twitter:card", content: "summary" },
        ...seo(ctx, { title: SITE_TITLE, description: SITE_DESCRIPTION }).meta,
        { property: "og:site_name", content: "Zomi Translator" },
        { name: "theme-color", content: "#F6F1E8" },
        { name: "color-scheme", content: "light dark" },
        { name: "apple-mobile-web-app-capable", content: "yes" },
        { name: "mobile-web-app-capable", content: "yes" },
        { name: "apple-mobile-web-app-status-bar-style", content: "default" },
        { name: "apple-mobile-web-app-title", content: "Zomi Translator" },
        ...(url === undefined ? [] : [{ property: "og:url", content: url }]),
      ],
      links: [
        { rel: "stylesheet", href: themeCss },
        { rel: "stylesheet", href: appCss },
        { rel: "manifest", href: "/manifest.webmanifest" },
        { rel: "icon", type: "image/png", href: "/favicon.png" },
        { rel: "apple-touch-icon", href: "/icon.png" },
        ...(url === undefined ? [] : [{ rel: "canonical", href: url }]),
      ],
    };
  },
  component: RootComponent,
  notFoundComponent: NotFound,
});

function RootComponent() {
  useEffect(() => {
    installProblemReporting();
    warmUpDictionary();
    // Offline support: cache the app shell so the site (including the bundled
    // dictionary) keeps working with no connection after the first visit.
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Offline caching is a progressive enhancement — ignore failures.
      });
    }
  }, []);

  return (
    <RootDocument>
      <AppErrorBoundary>
        <AuthProvider>
          <HistorySyncer />
          <TooltipProvider>
            <Toaster position="bottom-center" />
            <Outlet />
          </TooltipProvider>
        </AuthProvider>
      </AppErrorBoundary>
    </RootDocument>
  );
}

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Applies the saved theme before the first paint (see src/lib/appearance.ts). */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
        <HeadContent />
      </head>
      <body className="bg-z-bg">
        {children}
        <Scripts />
      </body>
    </html>
  );
}
