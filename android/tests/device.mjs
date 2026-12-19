// Run against a dedicated emulator with the debug APK already installed.
// Never select a connected phone or a desktop browser implicitly.
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { chromium, expect } from "@playwright/test";
import bundled from "../../src/policy.json" with { type: "json" };

const device = process.argv[2];
if (!/^emulator-\d+$/.test(device ?? ""))
  throw new Error(
    "Specify an Android test emulator, e.g. npm run android:device -- emulator-5596",
  );
const sdk =
  process.env.ANDROID_HOME ||
  process.env.ANDROID_SDK_ROOT ||
  (process.env.LOCALAPPDATA &&
    join(process.env.LOCALAPPDATA, "LoanStudio", "sdk"));
const adb = (...args) =>
  execFileSync(
    sdk
      ? join(
          sdk,
          "platform-tools",
          process.platform === "win32" ? "adb.exe" : "adb",
        )
      : "adb",
    ["-s", device, ...args],
    { encoding: "utf8", timeout: 15000 },
  ).trim();
const app = "io.github.hardids.loanstudio.debug";
adb(
  "shell",
  "am",
  "start",
  "-W",
  "-n",
  app + "/io.github.hardids.loanstudio.MainActivity",
);
const pid = adb("shell", "pidof", app);
if (!/^\d+$/.test(pid))
  throw new Error("Start the debug APK on the emulator first.");
const port = adb(
  "forward",
  "tcp:0",
  "localabstract:webview_devtools_remote_" + pid,
);
const source =
  "https://raw.githubusercontent.com/hardids/loan-studio/main/src/policy.json";
const cacheKey = "loan-studio.public-policy.v1";
let browser;
try {
  const endpoint = "http://127.0.0.1:" + port;
  await expect
    .poll(
      async () => {
        try {
          const targets = await (await fetch(endpoint + "/json/list")).json();
          return targets.some((target) =>
            target.url.startsWith("https://appassets.androidplatform.net/app/"),
          );
        } catch {
          return false;
        }
      },
      { timeout: 15000 },
    )
    .toBe(true);
  browser = await chromium.connectOverCDP(endpoint, { noDefaults: true });
  const page = browser.contexts()[0].pages()[0];
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  const button = (name) => page.getByRole("button", { name, exact: true });
  const loan = () => expect(page.locator("h1")).toHaveText("대출 상환 계산기");
  const goHome = async () => {
    await button("주택 매매").click();
    await expect(page.locator("h1")).toHaveText("주택 매매 한도");
  };
  const back = () => adb("shell", "input", "keyevent", "4");
  const restart = async () => {
    await page.reload({ waitUntil: "domcontentloaded" });
    await loan();
  };
  const fits = async () => {
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  };
  const fail = (route) => route.abort("internetdisconnected");
  const respond = (json) => (route) =>
    route.fulfill({
      json,
      headers: { "Access-Control-Allow-Origin": "*" },
    });
  await expect(page.locator("h1")).toBeVisible({ timeout: 10000 });
  const saved = await page.evaluate(
    (key) => localStorage.getItem(key),
    cacheKey,
  );
  try {
    await page.evaluate((key) => localStorage.removeItem(key), cacheKey);
    await page.route(source, fail);
    await page.route("**/postcode/prod/postcode.v2.js", fail);
    await restart();
    await fits();
    await expect(page.locator(".heroValue")).toHaveText("2,568,225원");
    await button("만기일시").click();
    await page.locator("#amount").fill("100010000");
    await page.getByLabel("연 금리").first().fill("4.02");
    await expect(page.locator(".heroValue")).toHaveText("335,034원");
    await expect(page.locator(".summary")).toContainText("4,020,408원");
    await button("비교안 추가").click();
    await page.getByLabel("연 금리").first().fill("4.0201");
    await expect(page.locator("#compare-results")).toContainText("+0.0001%p");
    await button("A안 수정").click();
    await expect(page.getByLabel("연 금리").first()).toHaveValue("4.02");
    console.log("PASS  bundled assets, won rounding and A/B rate precision");

    await restart();
    await button("월 예산 역산").click();
    await expect(page.locator(".budget .heroValue")).toHaveText("11,681,221원");
    await button("이 금액으로 상세 계산").click();
    await expect(page.locator("#amount")).toHaveValue("11,681,221");
    await page.locator(".advanced summary").click();
    await page.getByLabel("중도상환 적용").check();
    await page.getByLabel("추가 상환원금").fill("2000000");
    await page.getByLabel("그래프 연도 선택").selectOption("1");
    await expect(
      page.locator(".schedule tbody tr").first().locator("td").nth(4),
    ).toHaveText("2,000,000");
    console.log("PASS  monthly budget, prepayment and schedule");

    await goHome();
    await fits();
    await expect(page.locator(".policyStatus")).toContainText("저장본 사용");
    await page.locator(".policyHistory summary").click();
    await expect(page.locator(".historyTable")).toBeVisible();
    await page.locator(".policyHistory summary").click();
    await button("아파트 주소 검색").click();
    await expect(page.getByRole("alert")).toContainText("불러오지 못했습니다");
    back();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await button("지역 직접 선택").click();
    await page.getByLabel("주택 소재 지역").selectOption("local");
    await expect(page.locator(".addressField")).toContainText(
      "지방 비규제지역",
    );
    await page.getByLabel("금리 유형").selectOption("variable");
    await expect(page.locator(".stressEquation")).toContainText(
      "+" +
        Math.round(bundled.stress.local.base * bundled.stress.local.basic) /
          100 +
        "%p",
    );
    await page.getByLabel("생애최초 주택구입 우대 적용").check();
    await expect(page.locator(".purchaseRules")).toBeVisible();
    back();
    await loan();
    await expect(page.locator("#amount")).toHaveValue("11,681,221");
    console.log(
      "PASS  offline housing, history, address fallback, stress, eligibility and Android Back",
    );

    await restart();
    await goHome();
    const value = page.locator(".homeSummary .heroValue");
    const original = await value.innerText();
    const next = structuredClone(bundled);
    next.credit.ltv.regulated = 10;
    next.credit.checkedAt = new Date(
      Date.parse(next.credit.checkedAt) + 1000,
    ).toISOString();
    await page.unroute(source);
    await page.route(source, respond(next));
    await button("다시 확인").click();
    await expect(page.locator(".policyStatus")).toContainText("새 공시");
    await expect(value).toHaveText(original);
    await restart();
    await goHome();
    await expect(value).not.toHaveText(original);
    const updated = await value.innerText();
    await page.unroute(source);
    await page.route(source, respond({ ...next, credit: null }));
    await restart();
    await goHome();
    await expect(page.locator(".policyStatus")).toContainText("저장본 사용");
    await expect(value).toHaveText(updated);
    await page.unroute(source);
    await page.route(source, fail);
    await restart();
    await goHome();
    await expect(value).toHaveText(updated);
    expect(errors).toEqual([]);
    console.log(
      "PASS  updates never change an active loan, invalid or unavailable data keeps verified cache",
    );
    await page.unroute(source);
    await page.route(source, respond(next));
    await expect(page.locator(".policyStatus")).toContainText("공시 자료 확인", {
      timeout: 8000,
    });
    await expect(value).toHaveText(updated);
    expect(errors).toEqual([]);
    console.log("PASS  a failed startup check recovers without losing the result");
  } finally {
    await page.unrouteAll({ behavior: "wait" });
    await page.evaluate(
      ([key, data]) => {
        if (data === null) localStorage.removeItem(key);
        else localStorage.setItem(key, data);
      },
      [cacheKey, saved],
    );
    await restart();
  }
} finally {
  await browser?.close();
  adb("forward", "--remove", "tcp:" + port);
}
