import { createHash } from "crypto";
import fs from "fs";
import path from "path";

import { cloudflare } from "@cloudflare/vite-plugin";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

/**
 * Writes site-manifest.json into the client build: every published file with its SHA-256, so the
 * zomitranslator.com cPanel mirror (public/zomi-sync.php) can copy new versions automatically.
 * cpanel-htaccess.txt is installed there as .htaccess and cpanel-index.txt as index.html.
 *
 * The site now renders pages on the server, so the mirror's index.html is the static app shell that
 * TanStack Start prerenders at build time (spa mode → _shell.html). It runs after that prerender.
 */
function siteManifest(): Plugin {
  return {
    name: "zomi-site-manifest",
    apply: "build",
    enforce: "post",
    buildApp: {
      order: "post",
      async handler(builder) {
        const client = builder.environments.client;
        if (!client) return;
        const outDir = path.resolve(client.config.root, client.config.build.outDir);
        const shell = path.join(outDir, "_shell.html");
        if (!fs.existsSync(shell)) throw new Error("zomi-site-manifest: the prerendered app shell is missing");
        // The mirror gets the shell as a plain-text copy; the live site never serves it as a page.
        fs.renameSync(shell, path.join(outDir, "cpanel-index.txt"));

        const files: { path: string; sha256: string; size: number; as?: string }[] = [];
        const walk = (dir: string): void => {
          for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            const rel = path.relative(outDir, full).split(path.sep).join("/");
            if (entry.isDirectory()) {
              if (rel !== "downloads" && rel !== ".vite") walk(full);
              continue;
            }
            if (rel === "site-manifest.json" || rel.startsWith(".")) continue;
            const data = fs.readFileSync(full);
            files.push({
              path: rel,
              sha256: createHash("sha256").update(data).digest("hex"),
              size: data.length,
              ...(rel === "cpanel-htaccess.txt" ? { as: ".htaccess" } : {}),
              ...(rel === "cpanel-index.txt" ? { as: "index.html" } : {}),
            });
          }
        };
        walk(outDir);
        files.sort((a, b) => a.path.localeCompare(b.path));
        const version = createHash("sha256")
          .update(files.map((f) => `${f.path}:${f.sha256}`).join("\n"))
          .digest("hex")
          .slice(0, 12);
        fs.writeFileSync(
          path.join(outDir, "site-manifest.json"),
          JSON.stringify({ version, builtAt: new Date().toISOString(), files }, null, 2)
        );
      },
    },
  };
}

// https://tanstack.com/start/latest/docs/framework/react/guide/hosting#cloudflare-workers
export default defineConfig({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  // The app builds to one Cloudflare Worker (server rendering, server functions, API routes) plus its static
  // files. tanstackStart() must come before react(). Styles still build with Tailwind 3 through postcss.config.js.
  // spa: also prerender a static app shell, used only by the zomitranslator.com cPanel mirror.
  plugins: [
    cloudflare({ viteEnvironment: { name: "ssr" } }),
    tanstackStart({ spa: { enabled: true } }),
    react(),
    siteManifest(),
  ],
  environments: {
    ssr: { build: { minify: true, rolldownOptions: { output: { keepNames: true } } } },
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  // Expose both VITE_* (Vite default) and EXPO_PUBLIC_* (Rork's cross-platform
  // public-env convention, written by tools like getOrCreateAuthConfig).
  envPrefix: ["VITE_", "EXPO_PUBLIC_"],
});
