import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite-plus";

// The Spring Boot API the dev server forwards /api and /media to. If 8080 is taken on your machine:
// API_URL=http://localhost:8081 pnpm dev:storefront
const apiUrl = process.env.API_URL ?? "http://localhost:8080";

export default defineConfig({
  // "@/..." imports come from the paths in tsconfig.json.
  resolve: { tsconfigPaths: true },
  // TanStack Start: file-based routes in src/routes, server-side rendering for SEO.
  plugins: [tailwindcss(), tanstackStart(), react()],
  server: {
    port: 3000,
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
