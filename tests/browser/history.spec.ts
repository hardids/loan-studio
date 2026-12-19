import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { use2026H2 } from "./notice";

async function showHistory(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "주택 매매", exact: true }).click();
  await page.locator(".policyHistory summary").click();
  await expect(page.locator(".historyTable")).toBeVisible();
}
async function fits(page: Page) {
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        [
          ...document.querySelectorAll(
            ".historyTable,.historyImpact,.historyChoice",
          ),
        ].every((n) => n.scrollWidth <= n.clientWidth + 1),
    ),
  ).toBe(true);
}

test("an unknown history link never substitutes an example, including in-page navigation", async ({
  page,
}) => {
  await use2026H2({ page });
  await page.goto("/#policy-history-2026-12-01T00:00:00Z");
  const box = page.locator(".policyHistory");
  await expect(box).toContainText("요청한 변경 이력을 찾을 수 없습니다");
  await expect(
    box.locator(".historyTable,.historyLinks,.historyImpact"),
  ).toHaveCount(0);
  await fits(page);
  await box.getByRole("combobox").selectOption("0");
  await expect(box.locator(".historyTable")).toBeVisible();
  await page.getByRole("button", { name: "대출 계산", exact: true }).click();
  await page.goto("/#policy-history-unknown");
  await expect(box).toContainText("요청한 변경 이력을 찾을 수 없습니다");
  await page.goto("/#policy-history");
  await expect(box.locator(".historyTable")).toBeVisible();
});
test("past FSC cases stay separate from automatic revisions and do not replace active rates", async ({
  page,
}) => {
  await use2026H2({ page });
  await showHistory(page);
  const box = page.locator(".policyHistory");
  await expect(box).toContainText("자동 기록 0건");
  await expect(box).toContainText("−30%p");
  await expect(
    box.getByRole("link", { name: "금융위 발표 원문" }),
  ).toHaveAttribute("href", /87222$/);
  await expect(box.locator(".historyImpact")).toHaveCount(0);
  const price = page.locator(".homeSummary .heroValue");
  const original = await price.innerText();
  await box.getByRole("combobox").selectOption("1");
  await expect(box).toContainText("−2억 원");
  await expect(box).toContainText("−4억 원");
  await expect(price).toHaveText(original);
  await fits(page);
});
test("two saved revisions show the earlier values and live A/B impact at the same inputs", async ({
  page,
}) => {
  const { history, ...current } = JSON.parse(
    readFileSync("tests/fixtures/2026h2.json", "utf8"),
  );
  const middle = structuredClone(current);
  middle.credit.ltv.regulated = 30;
  const old = structuredClone(middle);
  old.stress.capital.base = 2.5;
  old.credit.bands[1].amount = 5e8;
  old.zones.hot = old.zones.hot.filter((n: string) => n !== "경기 하남시");
  history.entries = [
    { at: "2026-12-21T15:15:00Z", before: middle, after: current },
    { at: "2026-12-20T10:00:00Z", before: old, after: middle },
  ];
  await page.route("**/src/policy.json*", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: "export default " + JSON.stringify({ ...current, history }),
    }),
  );
  await showHistory(page);
  const box = page.locator(".policyHistory");
  await expect(box.locator("summary")).toContainText("최근 변경 2026.12.22");
  await expect(box.locator(".historyTable tbody tr")).toHaveCount(1);
  await expect(box.locator("td")).toHaveText(["30%", "40%", "+10%p"]);
  await expect(box.locator(".historyQuote")).toContainText("+8,000만 원");
  await page.getByRole("button", { name: "비교안 추가" }).click();
  await page.getByLabel("생애최초 주택구입 우대 적용").check();
  await expect(box.locator(".historyImpact")).toContainText("B안 예상 한도");
  await expect(box.locator(".historyQuote")).toContainText("변동 없음");
  await page.getByRole("button", { name: "A안 수정" }).click();
  await expect(box.locator(".historyQuote")).toContainText("+8,000만 원");
  await box.getByRole("combobox").selectOption("1");
  await expect(box).toContainText("신규 지정");
  await expect(box).toContainText("−1억 원");
  await expect(box).toContainText("+0.5%p");
  await fits(page);

  // A link in an older GitHub issue opens that revision even after a newer one arrives.
  await page.goto("about:blank");
  await page.goto("/#policy-history-2026-12-20T10:00:00Z");
  await expect(box.locator("summary")).toBeInViewport();
  await expect(box.getByRole("combobox")).toHaveValue("1");
  await expect(box.locator(".historyTable")).toBeVisible();
  await expect(box).toContainText("−1억 원");
  await page.goto("/#policy-history-2026-12-19T10:00:00Z");
  await expect(box).toContainText("요청한 변경 이력을 찾을 수 없습니다");
  await expect(
    box.locator(".historyTable,.historyImpact,.historyLinks"),
  ).toHaveCount(0);
  await page.goto("/#policy-history");
  await expect(box.getByRole("combobox")).toHaveValue("0");
  await expect(box.locator(".historyTable")).toBeVisible();
  await box.locator("summary").click();
  await expect(box.locator(".historyTable")).not.toBeVisible();
});
