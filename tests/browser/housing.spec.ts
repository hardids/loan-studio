import { test, expect } from "@playwright/test";
import { use2026H2 } from "./notice";
test.beforeEach(use2026H2);
test("rate type, fixed period and maturity automatically update stress and the transferred limit", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "주택 매매", exact: true }).click();
  await page.getByLabel("주택 매매가").fill("120000");
  await page.getByLabel("인정 연소득").fill("5000");
  const type = page.getByLabel("금리 유형");
  const eq = page.locator(".stressEquation");
  await expect(eq).toContainText("+0%p");
  await type.selectOption("variable");
  await expect(eq).toContainText("+3%p");
  await expect(page.locator(".stressImpact")).toContainText(
    "9,858만 9,413 원 감소",
  );
  await type.selectOption("mixed");
  const period = page.getByLabel("초기 고정 기간");
  await expect(period).toHaveValue("5");
  await expect(eq).toContainText("+2.4%p");
  await period.fill("31");
  await expect(page.locator(".homeSummary")).toHaveCount(0);
  await period.fill("15");
  await expect(eq).toContainText("+1.2%p");
  await page.getByRole("button", { name: "5년", exact: true }).click();
  await page.getByLabel("상환 기간").fill("10");
  await expect(eq).toContainText("+1.2%p");
  await page.getByLabel("상환 기간").fill("30");
  await type.selectOption("periodic");
  await expect(page.getByLabel("금리 변경 주기")).toHaveValue("5");
  await expect(eq).toContainText("+1.2%p");
  await expect(eq).toContainText("심사 5.2%");
  await expect(page.locator(".homeSummary .heroValue")).toHaveText(
    "3억 352만 848 원",
  );
  await expect(page.locator(".homeJump")).toContainText("3억 352만 848 원");
  await expect(page.locator(".homeSummary .summaryStats")).toContainText(
    "1,449,055원",
  );
  await page.getByRole("button", { name: "이 한도로 상환 계산" }).click();
  await expect(page.locator("#amount")).toHaveValue("303,520,848");
  await expect(page.getByLabel("연 금리").first()).toHaveValue("4");
  await expect(page.locator(".heroValue")).toHaveText("1,449,055원");
});

test("bank-specific premium can be validated, cleared and reset to automatic", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "주택 매매", exact: true }).click();
  const type = page.getByLabel("금리 유형");
  await type.selectOption("mixed");
  const edit = page.getByRole("button", { name: "금융사 확인값 사용" });
  const field = page.getByLabel("금융사 확인 스트레스 가산금리");
  await edit.click();
  await expect(field).toHaveValue("2.4");
  await field.clear();
  await expect(page.locator(".homeSummary")).toHaveCount(0);
  await field.fill("0.8");
  await expect(page.locator(".stressImpact")).toContainText("직접 입력 +0.8%p");
  await page.getByRole("button", { name: "자동 계산으로 복귀" }).click();
  await expect(field).toHaveCount(0);
  await expect(page.locator(".stressEquation")).toContainText("+2.4%p");
  await edit.click();
  await field.fill("1.1");
  await type.selectOption("fixed");
  await expect(field).toHaveCount(0);
  await expect(page.locator(".stressEquation")).toContainText("+0%p");
  await type.selectOption("variable");
  await expect(page.locator(".stressEquation")).toContainText("+3%p");
});
test("DTI controls the non-bank limit, comparison and loan transfer", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "주택 매매", exact: true }).click();
  await page.getByLabel("주택 매매가").fill("120000");
  await page.getByLabel("인정 연소득").fill("5000");
  await page.getByLabel("금융권").selectOption("other");
  const hero = page.locator(".homeSummary .heroValue");
  await expect(hero).toHaveText("3억 4,910만 1,928 원");
  await expect(page.locator(".homeSummary p")).toContainText("DTI");
  await expect(
    page.locator(".ratioTable tr").filter({ hasText: "DTI" }).locator("td"),
  ).toHaveText(["40%", "40.0%"]);
  await page.getByRole("button", { name: "비교안 추가" }).click();
  await page.getByLabel("생애최초 주택구입 우대 적용").check();
  await expect(hero).toHaveText("4억 3,637만 7,513 원");
  const delta = (name: string) =>
    page
      .locator("#home-compare tr")
      .filter({ has: page.getByRole("rowheader", { name, exact: true }) })
      .locator("td")
      .last();
  await expect(delta("DTI 기준 비율")).toHaveText("+20%p");
  await expect(delta("최종 예상 한도")).toHaveText("+87,275,585원");
  await page.getByRole("button", { name: "두 한도로 A/B 상환 비교" }).click();
  await expect(page.locator("#amount")).toHaveValue("436,377,513");
  await page.getByRole("button", { name: "A안 수정" }).click();
  await expect(page.locator("#amount")).toHaveValue("349,101,928");
});

test("existing debt, annual interest and DTI exemptions stay independent between cases", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "주택 매매", exact: true }).click();
  await page.getByLabel("주담대 연간 원리금").fill("500");
  await page.getByLabel("기타 대출 연간 원리금").fill("600");
  const interest = page.getByLabel("기타 대출 중 연간 이자");
  await expect(page.locator(".emptyResult")).toBeVisible();
  await interest.fill("601");
  await expect(interest).toHaveAttribute("aria-invalid", "true");
  await interest.fill("100");
  await expect(page.locator(".homeSummary")).toBeVisible();
  await page.getByRole("button", { name: "비교안 추가" }).click();
  await page.getByRole("button", { name: "지역 직접 선택" }).click();
  await page.getByLabel("주택 소재 지역").selectOption("metro");
  await expect(
    page.locator(".ratioTable tr").filter({ hasText: "DTI" }),
  ).toContainText("60%");
  await page.getByLabel("주택 유형").selectOption("other");
  await expect(interest).toHaveCount(0);
  await expect(page.locator(".ratioTable")).toContainText("미적용");
  const row = (text: string) =>
    page.locator("#home-compare tr").filter({ hasText: text }).locator("td");
  await expect(row("기존 연간 부담액 (DTI)")).toHaveText([
    "6,000,000원",
    "미적용",
    "조건 변경",
  ]);
  await expect(row("기존 연간 원리금 (DSR)")).toHaveText([
    "11,000,000원",
    "11,000,000원",
    "동일",
  ]);
  await expect(row("DTI 기준 한도").nth(1)).toHaveText("미적용");
  await page.getByRole("button", { name: "A안 수정" }).click();
  await expect(interest).toHaveValue("100");
  await page.getByLabel("기타 대출 연간 원리금").fill("0");
  await expect(interest).toHaveCount(0);
  await expect(row("기존 연간 부담액 (DTI)").first()).toHaveText("5,000,000원");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
test("compare a first purchase with an ordinary purchase and carry both limits into repayment", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "주택 매매", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "검색 전 기본값" }),
  ).toContainText("투기과열지구");
  await page.getByLabel("인정 연소득").fill("70000");
  await expect(page.locator(".homeSummary .heroValue")).toHaveText(
    "3억 2,000만 원",
  );
  await page.getByRole("button", { name: "비교안 추가" }).click();
  await page.getByLabel("생애최초 주택구입 우대 적용").check();
  const row = page.locator("#home-compare tr").filter({
    has: page.getByRole("rowheader", { name: "최종 예상 한도", exact: true }),
  });
  await expect(row.locator("td").last()).toHaveText("+240,000,000원");
  await page.getByLabel("금리 유형").selectOption("variable");
  await expect(page.locator(".stressEquation")).toContainText("+3%p");
  await expect(page.getByLabel("금융사 확인 스트레스 가산금리")).toHaveCount(0);
  await expect(
    page
      .locator("#home-compare tr")
      .filter({ hasText: "스트레스 가산금리" })
      .locator("td"),
  ).toHaveText(["0%p", "3%p", "+3%p"]);
  await page.getByLabel("상환 기간").fill("25");
  await expect(
    page
      .locator("#home-compare tr")
      .filter({ hasText: "상환 기간" })
      .locator("td"),
  ).toHaveText(["30년", "25년", "−5년"]);
  await page.getByLabel("상환 기간").fill("30");
  await page.getByRole("button", { name: "두 한도로 A/B 상환 비교" }).click();
  await expect(page.locator("#amount")).toHaveValue("560,000,000");
  const diff = page.locator("#compare-results tr").filter({
    has: page.getByRole("rowheader", { name: "대출금", exact: true }),
  });
  await expect(diff.locator("td").last()).toHaveText("+240,000,000원");
  await page.getByRole("button", { name: "A안 수정" }).click();
  await expect(page.locator("#amount")).toHaveValue("320,000,000");
  await page.getByLabel("연 금리", { exact: false }).first().fill("4.5");
  const rateRow = page.locator("#compare-results tr").filter({
    has: page.getByRole("rowheader", { name: "연 금리", exact: true }),
  });
  await expect(rateRow.locator("td").last()).toHaveText("−0.5%p");
  await page.getByRole("button", { name: "주택 매매", exact: true }).click();
  await expect(
    page.getByLabel("생애최초 주택구입 우대 적용"),
  ).not.toBeChecked();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
