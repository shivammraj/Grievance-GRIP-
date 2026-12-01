import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const AXE_PATH = path.resolve(process.cwd(), "node_modules/axe-core/axe.min.js");
const ROUTES = [
  "/",
  "/repeat-intelligence",
  "/clusters/CL-001",
  "/interventions",
  "/analytics",
  "/upload",
];

test.describe("GRIP Core Pilot E2E Journey & Accessibility Audit", () => {
  test("Full route navigation + Cluster -> Hypothesis -> Interventions -> Analytics Simulate -> AI Assistant with zero console errors", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
    await expect(page.getByText(/Shadow Mode/i).first()).toBeVisible();

    await page
      .locator("#primary-sidebar")
      .getByRole("link", { name: "Repeat Intelligence" })
      .click();
    await expect(page.getByRole("heading", { name: /Repeat Intelligence/i })).toBeVisible();
    await expect(page.locator("#primary-sidebar")).toBeHidden();
    await page.locator("#sidebar-toggle-btn").click();
    await expect(page.locator("#primary-sidebar")).toBeVisible();

    await page.getByRole("button", { name: /Ask GRIP AI/i }).click();
    const aiDialog = page.getByRole("dialog", { name: "GRIP Intelligence" });
    await expect(aiDialog).toBeVisible();
    await expect(page.locator("#primary-sidebar")).toBeHidden();
    await aiDialog.getByRole("button", { name: "Find recurring water supply issues." }).click();
    await expect(aiDialog.getByText(/Water Supply/i).first()).toBeVisible();
    await page.keyboard.press("Escape");

    await page.goto("/repeat-intelligence");
    await expect(page.getByRole("heading", { name: /Repeat Intelligence/i })).toBeVisible();

    await page.goto("/clusters/CL-001");
    await expect(page.getByRole("heading", { name: /Cluster CL-001/i })).toBeVisible();
    const acceptBtn = page.getByRole("button", { name: /^Accept$/i }).first();
    await acceptBtn.click();

    await page.goto("/interventions");
    await expect(page.getByRole("heading", { name: /Interventions/i })).toBeVisible();
    await expect(page.getByText(/Monitoring/i).first()).toBeVisible();

    await page.goto("/analytics");
    await expect(page.getByRole("heading", { name: /Analytics/i })).toBeVisible();
    const simBtn = page.getByRole("button", { name: /Simulate 2 weeks later/i });
    await expect(simBtn).toBeVisible();
    await simBtn.click();
    await expect(page.getByText(/28d/i).first()).toBeVisible();

    await page.goto("/upload");
    await expect(page.getByRole("heading", { name: /Import/i }).first()).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("All 6 routes pass axe-core WCAG 2.2 AA and meet LCP/CLS thresholds", async ({ page }) => {
    const axeSource = fs.readFileSync(AXE_PATH, "utf-8");

    for (const route of ROUTES) {
      await page.addInitScript(() => {
        (window as unknown as { __gripMetrics?: { lcp: number; cls: number } }).__gripMetrics = {
          lcp: 0,
          cls: 0,
        };
        try {
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              (window as unknown as { __gripMetrics: { lcp: number } }).__gripMetrics.lcp =
                entry.startTime;
            }
          }).observe({ type: "largest-contentful-paint", buffered: true });
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries() as Array<
              PerformanceEntry & { value?: number; hadRecentInput?: boolean }
            >) {
              if (!entry.hadRecentInput && entry.value) {
                (window as unknown as { __gripMetrics: { cls: number } }).__gripMetrics.cls +=
                  entry.value;
              }
            }
          }).observe({ type: "layout-shift", buffered: true });
        } catch {
          // Ignore unsupported observers
        }
      });

      await page.goto(route, { waitUntil: "networkidle" });
      await page.addScriptTag({ content: axeSource });

      const axeResult = await page.evaluate(async () => {
        const w = window as unknown as {
          axe: {
            run: (
              ctx: Document,
              opts: unknown
            ) => Promise<{
              violations: Array<{ id: string; impact?: string; description: string }>;
            }>;
          };
          __gripMetrics?: { lcp: number; cls: number };
        };
        const res = await w.axe.run(document, {
          runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] },
        });
        return {
          violations: res.violations.map((v) => ({
            id: v.id,
            impact: v.impact,
            nodes: (
              v as unknown as { nodes: Array<{ html: string; failureSummary?: string }> }
            ).nodes.map((n) => `${n.html} :: ${n.failureSummary || ""}`),
          })),
          metrics: w.__gripMetrics || { lcp: 0, cls: 0 },
        };
      });

      console.log(
        `AUDIT ${route} -> axe_violations=${axeResult.violations.length}, LCP=${Math.round(
          axeResult.metrics.lcp
        )}ms, CLS=${axeResult.metrics.cls.toFixed(4)}`
      );
      if (axeResult.violations.length > 0) {
        console.log(`DETAILS ${route}:`, JSON.stringify(axeResult.violations, null, 2));
      }
      expect(axeResult.violations, `Axe violations on ${route}`).toEqual([]);
      expect(axeResult.metrics.lcp).toBeLessThan(2500);
      expect(axeResult.metrics.cls).toBeLessThan(0.1);
    }
  });
});
