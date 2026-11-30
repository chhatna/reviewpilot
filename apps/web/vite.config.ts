import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      // Forward API calls to the Fastify server during development.
      "/api": "http://localhost:3000",
    },
  },
  build: {
    outDir: "dist",
    // Recharts (d3) is a large but single vendor chunk; this is expected.
    chunkSizeWarningLimit: 900,
  },
});
