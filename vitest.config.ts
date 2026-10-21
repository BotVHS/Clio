import { defineConfig } from "vitest/config";
import { resolve } from "path";

export default defineConfig({
  // JSX amb el runtime automàtic (com Next): permet provar components i PDF (.tsx) sense importar React
  esbuild: { jsx: "automatic" },
  test: {
    environment: "node",
    globals: true,
    include: ["**/__tests__/**/*.test.ts"],
  },
  resolve: {
    alias: {
      "@": resolve(__dirname, "."),
    },
  },
});
