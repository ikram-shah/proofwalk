import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Static build into web/app/dist. Hosting deploy is a HUMAN_TODO step; the session only builds.
// `--mode mock` (used by the smoke test) builds into dist-mock and exposes no env variables at all: the prefix below
// matches nothing, so the VITE_FB_* keys in .env.local or the shell never reach it and the app runs on the MOCK
// provider and seed data. The normal build and the Hosting deploy (public: web/app/dist) keep the live config.
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  envPrefix: mode === "mock" ? "SMOKE_MOCK_NO_ENV_" : "VITE_",
  server: { fs: { allow: ["../.."] } },
  build: { outDir: mode === "mock" ? "dist-mock" : "dist", sourcemap: false, chunkSizeWarningLimit: 900 },
}));
