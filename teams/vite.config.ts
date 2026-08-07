import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Teams tabs are often hosted behind a reverse proxy; base "./" keeps assets portable.
export default defineConfig({
  plugins: [react()],
  base: "./",
  server: {
    port: 53000,
    strictPort: true,
  },
  build: {
    outDir: "dist",
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks: {
          "fluent-components": ["@fluentui/react-components"],
          "fluent-icons": ["@fluentui/react-icons"],
          teams: ["@microsoft/teams-js"],
        },
      },
    },
  },
});
