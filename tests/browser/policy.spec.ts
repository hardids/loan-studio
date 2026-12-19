import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";

const { stress, zones } = JSON.parse(readFileSync("src/policy.json", "utf8"));
const asDate = (value: string) =>
  new Date(value)
    .toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" })
    .replaceAll("-", ".");

test("배포할 공시 데이터로 규제지역과 금리 유형별 심사금리를 표시한다", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "주택 매매", exact: true }).click();
  await expect(page.locator(".zoneLinks a")).toContainText(
    asDate(zones.checkedAt),
  );
  for (const [option, rule] of [
    ["hot", stress.capital],
    ["local", stress.local],
  ] as const) {
    if (option === "local") {
      await page.getByRole("button", { name: "지역 직접 선택" }).click();
      await page.getByLabel("주택 소재 지역").selectOption(option);
    }
    for (const type of ["variable", "mixed", "periodic"]) {
      await page.getByLabel("금리 유형").selectOption(type);
      const weight = type === "variable" ? 100 : rule[type][0];
      const expected =
        Math.round((rule.base * rule.basic * weight) / 100 + 1e-8) / 100;
      await expect(page.locator(".stressEquation")).toContainText(
        "+" + expected + "%p",
      );
      await expect(page.locator(".stressRule")).toContainText(
        rule.stage + "단계",
      );
    }
  }
  await page.getByText("계산 범위와 공식 근거", { exact: true }).click();
  const panel = page.locator(".homeSources");
  await expect(panel).toContainText(stress.from + " ~ " + stress.through);
  await expect(panel).toContainText(asDate(stress.checkedAt));
  await expect(panel.locator('a[href$="/' + stress.fscId + '"]')).toHaveCount(
    1,
  );
  await expect(panel.locator('a[href$="stress_loan.php"]')).toHaveCount(1);
  for (const name of [...zones.hot, ...zones.regulated])
    await expect(panel).toContainText(name);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
