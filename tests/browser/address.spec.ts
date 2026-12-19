import { test, expect } from "@playwright/test";
import { use2026H2 } from "./notice";
test.beforeEach(use2026H2);
const sdk = "**/postcode/prod/postcode.v2.js";
test("addresses and A/B case switches recalculate stress without carrying a bank override", async ({
  page,
}) => {
  await page.route(sdk, (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `window.kakao={Postcode:class {
      constructor(options){this.options=options}
      embed(host){
        for(const [sido,sigungu] of [["인천","연수구"],["부산","해운대구"],["경기","화성시"],["서울","가상구"]]){
          const button=document.createElement("button");
          button.textContent=sigungu;
          button.onclick=()=>this.options.oncomplete({sido,sigungu,address:sido+" "+sigungu+" 테스트로"});
          host.append(button);
        }
      }
    }}`,
    }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "주택 매매", exact: true }).click();
  const choose = async (name: string) => {
    await page
      .getByRole("button", { name: /^(아파트 주소 검색|주소 다시 검색)$/ })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name, exact: true })
      .click();
  };
  const eq = page.locator(".stressEquation");
  const type = page.getByLabel("금리 유형");
  await type.selectOption("periodic");
  await choose("연수구");
  await expect(eq).toContainText("+1.2%p");
  await page.getByRole("button", { name: "비교안 추가" }).click();
  await page.getByRole("button", { name: "금융사 확인값 사용" }).click();
  await page.getByLabel("금융사 확인 스트레스 가산금리").fill("0.9");
  await expect(eq).toContainText("+0.9%p");
  await choose("해운대구");
  await expect(page.getByLabel("금융사 확인 스트레스 가산금리")).toHaveCount(0);
  await expect(eq).toContainText("+0.23%p");
  await expect(eq).toContainText("심사 4.23%");
  const row = page
    .locator("#home-compare tr")
    .filter({ hasText: "스트레스 가산금리" });
  await expect(row.locator("td")).toHaveText(["1.2%p", "0.23%p", "−0.97%p"]);
  await type.selectOption("mixed");
  await expect(eq).toContainText("+0.45%p");
  await type.selectOption("variable");
  await expect(eq).toContainText("+0.75%p");
  await page.getByRole("button", { name: "A안 수정" }).click();
  await expect(eq).toContainText("+1.2%p");
  await choose("가상구");
  await expect(page.locator(".addressField")).toContainText(
    "주소의 행정구역을 확인할 수 없습니다",
  );
  await expect(page.locator(".homeSummary")).toHaveCount(0);
  await choose("화성시");
  await expect(eq).toHaveCount(0);
  await expect(page.locator(".homeSummary")).toHaveCount(0);
  await page.getByLabel("주택 소재 지역").selectOption("local");
  await expect(eq).toContainText("+0.23%p");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
test("select, compare, isolate unknown districts and recover by manual selection", async ({
  page,
}) => {
  await page.route(sdk, (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `window.kakao={Postcode:class{constructor(o){this.o=o}embed(el){for(const district of ['수원시 영통구','수원시 권선구','화성시']){const btn=document.createElement('button');btn.textContent=district;btn.onclick=()=>this.o.oncomplete({sido:'경기',sigungu:district,address:'경기 '+district+' 예시로',buildingName:'테스트 아파트'});el.append(btn)}}}}`,
    }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "주택 매매", exact: true }).click();
  const choose = async (district: string) => {
    await page
      .getByRole("button", { name: /^(아파트 주소 검색|주소 다시 검색)$/ })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: district, exact: true })
      .click();
  };
  await choose("수원시 영통구");
  await page.getByRole("button", { name: "비교안 추가" }).click();
  await choose("수원시 권선구");
  await expect(page.locator(".addressField [role=status]")).toContainText(
    "수도권 비규제지역",
  );
  await expect(page.locator(".limitDetails")).toContainText("70%");
  await expect(
    page.locator(".ratioTable tr").filter({ hasText: "DTI" }),
  ).toContainText("60%");
  await page.getByRole("button", { name: "A안 수정" }).click();
  await expect(page.locator(".addressLabel")).toContainText("영통구");
  await expect(page.locator(".limitDetails")).toContainText("40%");
  await expect(
    page.locator(".ratioTable tr").filter({ hasText: "DTI" }),
  ).toContainText("40%");
  await choose("화성시");
  await expect(page.locator(".homeSummary")).toHaveCount(0);
  await page.getByLabel("주택 소재 지역").selectOption("hot");
  await expect(page.locator(".addressField [role=status]")).toContainText(
    "직접 선택",
  );
  await expect(page.locator(".addressLabel")).toHaveCount(0);
});
test("when address provider is unavailable users can still select a zone", async ({
  page,
}) => {
  await page.route(sdk, (r) => r.abort());
  await page.goto("/");
  await page.getByRole("button", { name: "주택 매매", exact: true }).click();
  await page.getByRole("button", { name: "아파트 주소 검색" }).click();
  await expect(page.getByRole("alert")).toContainText("불러오지 못했습니다");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "지역 직접 선택" }).click();
  await page.getByLabel("주택 소재 지역").selectOption("local");
  await expect(page.locator(".addressField [role=status]")).toContainText(
    "지방 비규제지역",
  );
});
