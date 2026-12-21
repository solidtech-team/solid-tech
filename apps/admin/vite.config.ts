import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite-plus";

// The Spring Boot API the dev server forwards /api and /media to. If 8080 is taken on your machine:
// API_URL=http://localhost:8081 pnpm dev:admin
const apiUrl = process.env.API_URL ?? "http://localhost:8080";

export default defineConfig({
  // File-based routes in src/routes; the plugin writes src/routeTree.gen.ts.
  plugins: [tanstackRouter({ target: "react", autoCodeSplitting: true }), react(), tailwindcss()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": { target: apiUrl, changeOrigin: true },
      // Product photos, which the API serves itself until they move to a CDN (#146).
      "/media": { target: apiUrl, changeOrigin: true },
    },
  },
  // Tests run with a browser-like DOM (happy-dom), so routes and screens behave as in the app.
  test: {
    environment: "happy-dom",
  },
  fmt: {
    ignorePatterns: ["src/routeTree.gen.ts"],
  },
  lint: {
    ignorePatterns: ["src/routeTree.gen.ts"],
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: { "vite-plus/prefer-vite-plus-imports": "error" },
    options: { typeAware: true, typeCheck: true },
  },
});
