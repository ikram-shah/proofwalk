import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Static build into web/app/dist. Hosting deploy is a HUMAN_TODO step; the session only builds.
export default defineConfig({
  plugins: [react()],
  server: { fs: { allow: ["../.."] } },
  build: { outDir: "dist", sourcemap: false, chunkSizeWarningLimit: 900 },
});
