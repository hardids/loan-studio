import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";

const { stress, zones, credit } = JSON.parse(
  readFileSync("src/policy.json", "utf8"),
);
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
  await expect(
    panel.locator('a[href="https://www.code.go.kr/stdcode/regCodeL.do"]'),
  ).toContainText("법정동코드");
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

test("현행 감독규정과 행정지도가 비율, 생애최초 안내와 A/B 비교에 반영된다", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "주택 매매", exact: true }).click();
  const ratio = (name: string) =>
    page
      .locator(".ratioTable tbody tr")
      .filter({ hasText: name })
      .locator("td")
      .first();
  await expect(page.locator(".creditStatus")).toContainText(
    asDate(credit.checkedAt),
  );
  await expect(ratio("LTV")).toHaveText(credit.ltv.regulated + "%");
  await expect(ratio("DTI")).toHaveText(credit.dti.hot + "%");
  await expect(ratio("DSR")).toHaveText(credit.dsr.bank + "%");
  await page.getByRole("button", { name: "비교안 추가" }).click();
  await page.getByLabel("생애최초 주택구입 우대 적용").check();
  await page.getByLabel("금융권").selectOption("other");
  await expect(ratio("LTV")).toHaveText(credit.ltv.firstMetro + "%");
  await expect(ratio("DTI")).toHaveText(credit.dti.first + "%");
  await expect(ratio("DSR")).toHaveText(credit.dsr.other + "%");
  await expect(page.locator(".purchaseRules")).toContainText(
    credit.first.moveInMonths + "개월",
  );
  await expect(
    page
      .locator("#home-compare tr")
      .filter({ hasText: "적용 LTV" })
      .locator("td")
      .first(),
  ).toHaveText(credit.ltv.regulated + "%");
  await page.getByRole("button", { name: "지역 직접 선택" }).click();
  await page.getByLabel("주택 소재 지역").selectOption("local");
  await expect(ratio("LTV")).toHaveText(credit.ltv.firstLocal + "%");
  await expect(ratio("DTI")).toHaveText("미적용");
  await expect(page.locator(".purchaseRules")).not.toContainText("전입");
  await page.getByText("계산 범위와 공식 근거", { exact: true }).click();
  await expect(page.locator(".creditBands tbody tr")).toHaveCount(
    credit.bands.length,
  );
  await expect(page.locator(".homeSources")).toContainText(
    credit.guidance.through,
  );
  for (const law of credit.laws)
    await expect(
      page.locator('.homeSources a[href$="flSeq=' + law.file + '"]'),
    ).toHaveCount(1);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
