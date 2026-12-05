import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

const entry = path => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  base: "./",
  build: {
    rollupOptions: {
      input: { root: entry("./index.html"), ja: entry("./ja/index.html"), en: entry("./en/index.html") },
    },
  },
});
