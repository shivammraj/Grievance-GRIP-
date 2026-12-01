import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./vitest.setup.ts"],
    include: ["tests/**/*.test.{ts,tsx}"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary"],
      include: [
        "src/lib/csv.ts",
        "src/lib/constants.ts",
        "src/lib/schemas.ts",
        "src/lib/security.ts",
        "src/lib/aiTemplates.ts",
        "src/lib/logger.ts",
        "src/components/StatusBadge.tsx",
        "src/components/RiskBadge.tsx",
        "src/components/HypothesisCard.tsx",
        "src/components/FilterBar.tsx",
        "src/components/DataTable.tsx",
        "src/components/AccessibleChartCard.tsx",
      ],
      thresholds: {
        lines: 85,
        functions: 85,
        statements: 85,
      },
    },
  },
});
