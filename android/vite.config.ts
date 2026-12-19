import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  publicDir: "../../public",
  build: {
    outDir: "../app/build/generated/web",
    emptyOutDir: true,
    target: "chrome108",
  },
});
