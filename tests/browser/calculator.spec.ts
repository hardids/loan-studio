import { test, expect } from "@playwright/test";
test.beforeEach(async ({ page }) => {
  await page.goto("/");
});
test("A/B keeps fractional rates and nonzero differences in both directions", async ({
  page,
}) => {
  await page.locator("#amount").fill("300000000");
  await page.getByLabel("전체 대출기간").fill("360");
  const rate = page.getByLabel("연 금리").first();
  await rate.fill("3.75");
  await page.getByRole("button", { name: "비교안 추가" }).click();
  const cells = page
    .locator("#compare-results tr")
    .filter({ hasText: "연 금리" })
    .locator("td");
  for (const [b, delta] of [
    ["3.7501", "+0.0001%p"],
    ["3.7499999", "−0.0000001%p"],
    ["3.75", "동일"],
  ]) {
    await rate.fill(b);
    await expect(cells).toHaveText(["3.75%", b + "%", delta]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
});
test("bullet loan displays the half-won interest rounded on every monthly payment", async ({
  page,
}) => {
  await page.getByRole("button", { name: "만기일시", exact: true }).click();
  await page.locator("#amount").fill("100010000");
  await page.getByLabel("전체 대출기간").fill("12");
  await page.getByLabel("연 금리").fill("4.02");
  await expect(page.locator(".heroValue")).toHaveText("335,034원");
  await expect(page.locator(".summary")).toContainText("4,020,408원");
});
test("clearing and retyping a prepayment preserves focus and all digits", async ({
  page,
}) => {
  await page.locator(".advanced summary").click();
  await page.getByLabel("중도상환 적용").check();
  const input = page.getByLabel("추가 상환원금");
  await input.clear();
  await expect(input).toHaveAttribute("aria-invalid", "true");
  await input.pressSequentially("2000000");
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("2000000");
  await expect(page.locator(".advanced")).toHaveAttribute("open", "");
  await page.getByLabel("그래프 연도 선택").selectOption("1");
  await expect(
    page.locator(".schedule tbody tr").first().locator("td").nth(4),
  ).toHaveText("2,000,000");
});

test("last payment includes the entire early payoff and fee", async ({
  page,
}) => {
  await page.getByRole("button", { name: "만기일시" }).click();
  await page.locator(".advanced summary").click();
  await page.getByLabel("중도상환 적용").check();
  await page.getByLabel("중도상환 회차").fill("3");
  await page.getByLabel("남은 원금 전액").check();
  await page.getByLabel("중도상환수수료").fill("1");
  const last = page.locator(".secondaryPay b");
  await expect(last).toHaveText("30,425,000원");
  await page.getByLabel("그래프 연도 선택").selectOption("1");
  for (const method of ["만기일시", "원금균등", "원리금균등"]) {
    await page.getByRole("button", { name: method, exact: true }).click();
    const total = page
      .locator(".schedule tbody tr")
      .last()
      .locator("td")
      .nth(6);
    await expect(last).toHaveText((await total.innerText()) + "원");
  }
});

test("comparison reports the effective plan and actual payoff, including grace", async ({
  page,
}) => {
  await page.locator(".advanced summary").click();
  await page.getByLabel("중도상환 적용").check();
  await page.getByLabel("중도상환 회차").fill("3");
  await page.getByLabel("추가 상환원금").fill("5000000");
  await page.getByLabel("상환 후 일정").selectOption("short");
  await page.getByRole("button", { name: "비교안 추가" }).click();
  await page.getByRole("button", { name: "원금균등", exact: true }).click();
  const plans = page
    .getByRole("row")
    .filter({ hasText: "중도상환 조건" })
    .locator("td");
  await expect(plans.nth(0)).toContainText("기간 단축");
  await expect(plans.nth(1)).toContainText("만기 유지");
  await expect(plans.nth(2)).toHaveText("조건 변경");
  await expect(
    page.getByRole("row").filter({ hasText: "실제 완납 회차" }).locator("td"),
  ).toHaveText(["10회", "12회", "+2회"]);
  await page.getByRole("button", { name: "원리금균등", exact: true }).click();
  await page.locator(".advanced summary").click();
  await page.getByLabel("거치기간").fill("3");
  await expect(plans.nth(1)).toContainText("만기 유지");
  await page.getByLabel("남은 원금 전액").check();
  await expect(plans.nth(1)).toContainText("완납");
});

test("rate comparison stops when the original rate cannot support the same extra principal", async ({
  page,
}) => {
  await page.locator("#amount").fill("300000000");
  await page.getByLabel("전체 대출기간").fill("360");
  await page.getByLabel("연 금리").fill("2");
  await page.locator(".advanced summary").click();
  await page.getByLabel("금리 변경 적용").check();
  await page.getByLabel("변경 시작 회차").fill("13");
  await page.getByLabel("변경 후 연 금리").fill("6");
  await page.getByLabel("중도상환 적용").check();
  await page.getByLabel("중도상환 회차").fill("120");
  await page.getByLabel("추가 상환원금").fill("240000000");
  const effect = page.locator(".effect").filter({ hasText: "금리 변경 효과" });
  await expect(effect).toContainText("비교할 수 없습니다");
  await expect(effect).toContainText("219,192,442원");
  await expect(effect).not.toContainText("대비 총이자");
  await page.getByLabel("추가 상환원금").fill("200000000");
  await expect(effect).toContainText("대비 총이자");
});

test("a late year scrolls into view and graph edge markers select their own year", async ({
  page,
}) => {
  await page.getByLabel("전체 대출기간").fill("360");
  await page.locator(".advanced summary").click();
  await page.getByLabel("금리 변경 적용").check();
  await page.getByLabel("변경 시작 회차").fill("10");
  const expanded = page.locator('.yearRow[aria-expanded="true"]');
  await page.getByLabel("그래프 연도 선택").selectOption("30");
  await expect(expanded).toContainText("349~360회차");
  await expect(expanded).toBeInViewport({ ratio: 0.95 });
  await expect(expanded).toBeFocused();
  await page.locator(".graph circle").nth(1).click();
  await expect(expanded).toContainText("1~12회차");
  await expect(expanded).toBeInViewport();
});
test("precise amount, slider range and independent comparison", async ({
  page,
}) => {
  const amount = page.getByLabel("대출금", { exact: true });
  const slider = page.getByRole("slider");
  await expect(slider).toHaveAttribute("max", "3000000000");
  await expect(amount).toHaveValue("30,000,000");
  await slider.focus();
  await slider.press("ArrowRight");
  await expect(amount).toHaveValue("31,000,000");
  await expect(page.locator(".krAmount")).toHaveText("3,100만 원");
  await amount.fill("123450000");
  await amount.press("Tab");
  await page.getByLabel("슬라이더 범위").selectOption("1000000000");
  await expect(amount).toHaveValue("123,450,000");
  await amount.fill("80000000");
  await page.getByLabel("슬라이더 범위").selectOption("100000000");
  await page.getByRole("button", { name: "+1억", exact: true }).click();
  await expect(amount).toHaveValue("180,000,000");
  await expect(page.getByLabel("슬라이더 범위")).toHaveValue("500000000");
  await page.getByRole("button", { name: "비교안 추가" }).click();
  await expect(page.locator(".compare p")).toContainText("같습니다");
  await page.getByRole("slider").press("ArrowRight");
  await expect(amount).toHaveValue("185,000,000");
  await page.getByRole("button", { name: "A안 수정" }).click();
  await expect(amount).toHaveValue("180,000,000");
  await amount.fill("");
  await expect(page.locator(".emptyResult")).toContainText(
    "대출금을 입력해 주세요",
  );
});
test("long schedule, combined events and budget transfer", async ({ page }) => {
  await page.getByLabel("전체 대출기간", { exact: true }).fill("360");
  for (let n = 0; n < 5; n++) await page.getByRole("slider").press("ArrowLeft");
  await expect(page.getByLabel("대출금", { exact: true })).toHaveValue(
    "25,000,000",
  );
  await page.getByText("추가 조건", { exact: false }).first().click();
  await page.getByLabel("중도상환 적용").check();
  await page.getByLabel("금리 변경 적용").check();
  await page.getByLabel("중도상환 회차").fill("2");
  await page.getByLabel("남은 원금 전액").check();
  await expect(page.locator(".schedule .meta")).toHaveText("총 2회");
  await expect(page.locator(".effect")).toHaveCount(2);
  await page.getByLabel("그래프 연도 선택").selectOption("1");
  await expect(
    page.locator(".schedule tbody tr").last().locator("td").last(),
  ).toHaveText("0");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.getByRole("button", { name: "월 예산 역산" }).click();
  await page.getByLabel("연 금리").fill("0");
  await page.getByRole("button", { name: "이 금액으로 상세 계산" }).click();
  await expect(page.getByLabel("대출금", { exact: true })).toHaveValue(
    "12,000,000",
  );
  await expect(page.locator(".heroValue")).toHaveText("1,000,000원");
  await expect(page.locator(".effect")).toHaveCount(0);
});

test("30억 양 끝과 모바일 결과 읽기 순서", async ({ page }, testInfo) => {
  const slider = page.getByRole("slider");
  const amount = page.getByLabel("대출금", { exact: true });
  if (testInfo.project.name === "mobile") {
    await expect(page.locator(".heroValue")).toBeInViewport();
    const summary = await page.locator(".summary").boundingBox(),
      controls = await page.locator(".controls").boundingBox();
    expect(summary!.y + summary!.height).toBeLessThanOrEqual(controls!.y);
  }
  await slider.press("End");
  await expect(amount).toHaveValue("3,000,000,000");
  await slider.press("Home");
  await expect(page.locator(".emptyResult")).toBeVisible();
  await slider.press("ArrowRight");
  await expect(amount).toHaveValue("1,000,000");
  await amount.fill("3001234567");
  await expect(slider).toHaveAttribute("max", "4000000000");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
