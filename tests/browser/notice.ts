import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";

const reference = readFileSync("tests/fixtures/2026h2.json", "utf8");
export async function use2026H2({ page }: { page: Page }) {
  await page.clock.setFixedTime(new Date("2026-12-19T03:00:00Z"));
  await page.route("**/src/policy.json*", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: "export default " + reference,
    }),
  );
}
