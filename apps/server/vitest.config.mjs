import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    ...(process.env.CI ? { poolOptions: { forks: { maxForks: 2 } } } : {})
  }
});
