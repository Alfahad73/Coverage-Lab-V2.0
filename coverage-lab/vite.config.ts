import { cpSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { appVersion } from "./src/version.ts";

export default defineConfig({
  root: "web",
  // The small reference JS decoder avoids eager WebAssembly and preserves the strict local CSP.
  resolve: {
    alias: [
      {
        find: /^meshoptimizer$/,
        replacement: resolve(
          "node_modules/meshoptimizer/meshopt_decoder_reference.js",
        ),
      },
    ],
  },
  plugins: [
    react(),
    {
      name: "private-cesium-runtime",
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          if (
            req.url &&
            /^\/globe\/(?:Assets|Workers|Widgets|ThirdParty)\/[a-zA-Z0-9_./-]+$/.test(
              req.url,
            ) &&
            !req.url.includes("..")
          ) {
            req.url =
              "/@fs/" +
              resolve(
                "node_modules/cesium/Build/Cesium",
                req.url.slice(7),
              ).replaceAll("\\", "/");
          }
          next();
        });
      },
      writeBundle(options) {
        const target = resolve(options.dir!, "globe");
        mkdirSync(target, { recursive: true });
        for (const item of ["Workers", "Widgets", "Assets", "ThirdParty"])
          cpSync(
            resolve("node_modules/cesium/Build/Cesium", item),
            resolve(target, item),
            { recursive: true },
          );
        for (const item of ["LICENSE.md", "ThirdParty.json"]) {
          cpSync(resolve("node_modules/cesium", item), resolve(target, item));
        }
      },
    },
  ],
  // Shown in Settings, so anyone can say which version they run.
  define: { __APP_VERSION__: JSON.stringify(appVersion()) },
  build: { outDir: "../dist/web", emptyOutDir: true, chunkSizeWarningLimit: 5000 },
  server: {
    // During development, API calls go to the running collector.
    proxy: { "/api": `http://localhost:${process.env.PORT ?? 8505}` },
  },
});
