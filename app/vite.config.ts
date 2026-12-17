import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Relative base so the static build works on GitHub Pages under any path.
export default defineConfig({
  base: "./",
  plugins: [react()],
  worker: { format: "es" },
  build: { sourcemap: false, assetsInlineLimit: 0 },
});
