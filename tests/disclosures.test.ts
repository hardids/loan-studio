import assert from "node:assert/strict";
import test from "node:test";
import notice from "./fixtures/2026h2.json" with { type: "json" };
import current from "../src/policy.json" with { type: "json" };
import { resolveArea } from "../src/address.ts";
import { districtDesignations } from "../src/districts.ts";
import { homeExample, mortgage } from "../src/mortgage.ts";
import {
  bankSource,
  fscSource,
  zoneSource,
  stale,
  koreaDate,
} from "../src/policyRules.ts";
import {
  parseBank,
  parseRelease,
  parseZones as readZones,
  releaseIds,
  validateZoneChange,
} from "../scripts/disclosures.mjs";
import { checkPolicy as sync } from "../scripts/update-policy.mjs";
import { codeChanges } from "../scripts/legal-codes.mjs";

const parseZones = (html: string) => readZones(html, notice.zones.directory);
// This suite supplies archived zone and stress notices. The supervisor PDFs
// and their independent failure path are covered in credit.test.ts.
const checkPolicy = (previous: typeof notice, options: object) =>
  sync(previous, {
    directoryReader: async () => ({
      directory: previous.zones.directory,
      codes: previous.zones.directory,
      changes: [],
    }),
    ...options,
    creditReader: async () => {
      const { checkedAt, ...data } = previous.credit;
      return data;
    },
  });

const now = Date.parse("2026-12-19T06:00Z");
const today = koreaDate(now);
const index =
  '<div class="subject"><a href="/no010101/88341?q=ignore">목록</a></div>';
const region =
  '<div id="gyujeDiv"><div class="gyuje-box">' +
  "<!-- <h2>투기과열지구</h2><ul><li>(서울) 강남구(1개 지역)</li></ul> -->" +
  "<h2>조정대상지역 및 투기과열지구</h2><ul><li>(서울) 전 지역(25개 자치구)</li>" +
  "<li>(경기) 구리시, 과천시, 광명시, 성남시 분당구·수정구·중원구,<br>수원시 영통구·장안구·팔달구, " +
  "안양시 동안구, 용인시 기흥구·수지구, 의왕시, 하남시, 화성시 동탄구 (15개 지역)</li></ul></div></div>";
function table(name: string, rows: string[]) {
  return (
    '<table class="' +
    name +
    '">' +
    rows
      .map(
        (row) => "<tr><td>" + row.replaceAll("|", "</td><td>") + "</td></tr>",
      )
      .join("") +
    "</table>"
  );
}
const release =
  '<div class="day"><span>2026-12-10</span></div>' +
  table("", [
    "구분|현행|‘27.1.1일 ~ ’27.6.30일",
    "스트레스금리*|➊기본 적용비율|➋대출유형별 적용비율|스트레스금리*|➊기본 적용비율|➋대출유형별 적용비율",
    "주담대|수도권·규제지역|10.15대책3.0%|3단계100%|표2|12월말 은행연합회 고시예정*|3단계100%|표2",
    "지방(규제지역 外)|1.5%|2단계50%|2단계50%",
  ]) +
  table("", [
    "구분|변동형|기간",
    "5년미만|30%미만|30~50%|50~70%|70% 이상",
    "예시",
    "주담대|혼합형|100%|100%|3단계80% 2단계60%|3단계60% 2단계40%|3단계40% 2단계20%|0% (스트레스 금리 미적용)",
    "주기형|3단계40% 2단계30%|3단계30% 2단계20%|3단계20% 2단계10%",
  ]);
function rates(label: string, values: string) {
  const term = label + "대출만기";
  return table("stress_loan", [
    [
      label,
      term + "&lt;30%",
      "30%≤" + term + "&lt;50%",
      "50%≤" + term + "&lt;70%",
      "70%≤" + term,
    ].join("|"),
    "예)30년만기기준|5년이상~9년미만|9년이상~15년미만|15년이상~21년미만|21년이상",
    "실제 적용스트레스 금리|" +
      "수도권·규제지역|비수도권(규제지역 外)|".repeat(3) +
      "미적용",
    values,
  ]);
}
const row =
  "2026/06/30|2026/07/01 ~ 2026/12/31|1.50 * 단, ‘수도권·규제지역 주택담보대출의 경우 3.0% 지방(규제지역 外) 주택담보대출의 경우 0.75%";
const future = row
  .replace("2026/06/30", "2026/12/31")
  .replace("2026/07/01 ~ 2026/12/31", "2027/01/01 ~ 2027/06/30")
  .replace("3.0%", "2.5%");
const history = (list: string[]) =>
  table("resultList_ty02", ["공시일|적용기간|스트레스 금리", ...list]);
const bank =
  '<p class="item">공시일: 2026. 06. 30.</p>' +
  history([row]) +
  "변동형 : 금리변동주기가 5년 미만인 상품 - 산출된 스트레스 금리를 그대로(3.0% 또는 0.75%) 적용" +
  rates("고정금리기간", "2.40%|0.45%|1.80%|0.30%|1.20%|0.15%") +
  rates("금리변동주기", "1.20%|0.23%|0.90%|0.15%|0.60%|0.08%");

function sources(overrides: Record<string, string> = {}) {
  const pages: Record<string, string> = {
    [bankSource]: bank,
    [zoneSource]: region,
    [fscSource(88341)]: release,
    ...overrides,
  };
  return async (url: string) => {
    if (url.includes("?srchKey=")) return overrides.index ?? index;
    if (!pages[url]) throw new Error("offline");
    return pages[url];
  };
}
test("a new district must agree with MOLIT, replaces the live directory and leaves past snapshots unchanged", async () => {
  const original = notice.zones.directory;
  const directory = { ...original, "1199900000": "서울특별시 새구" };
  const registry = { entries: [], codes: original };
  const directoryReader = async () => ({
    codes: directory,
    directory,
    changes: codeChanges(original, directory),
  });
  const blocked = await checkPolicy(notice, {
    now,
    registry,
    directoryReader,
    get: sources(),
  });
  assert.deepEqual(blocked.failedSections, ["districts", "zones"]);
  assert.deepEqual(blocked.next.zones, notice.zones);
  assert.deepEqual(blocked.nextRegistry, registry);
  const get = sources({ [zoneSource]: region.replace("25개", "26개") });
  const accepted = await checkPolicy(notice, {
    now,
    registry,
    directoryReader,
    get,
  });
  assert.deepEqual(accepted.errors, []);
  assert.ok(accepted.changed);
  assert.deepEqual(accepted.changes, []);
  assert.equal(accepted.nextRegistry.entries.length, 1);
  assert.equal(accepted.nextRegistry.entries[0].changes[0].kind, "신설");
  const address = { sido: "서울", sigungu: "새구", address: "서울 새구" };
  assert.equal(resolveArea(address, notice.zones), null);
  assert.equal(resolveArea(address, accepted.next.zones), "hot");
  const repeated = await checkPolicy(accepted.next, {
    now: now + 1000,
    registry: accepted.nextRegistry,
    get,
    directoryReader: async () => ({ directory, codes: directory, changes: [] }),
  });
  assert.equal(repeated.changed, false);
  assert.equal(repeated.nextRegistry.entries.length, 1);
});
test("stable code renames are resolved against the correct directory without a spurious regulation change", async () => {
  const old = notice.zones.directory;
  const code = Object.keys(old).find(
    (key) => old[key as keyof typeof old] === "경기도 구리시",
  )!;
  const directory = { ...old, [code]: "경기도 가람시" };
  const changed = await checkPolicy(notice, {
    now,
    registry: { codes: old, entries: [] },
    directoryReader: async () => ({
      directory,
      codes: directory,
      changes: codeChanges(old, directory),
    }),
    get: sources({ [zoneSource]: region.replace("구리시", "가람시") }),
  });
  assert.deepEqual(changed.failedSections, []);
  assert.equal(changed.changes.length, 0);
  assert.equal(changed.nextRegistry.entries[0].changes[0].kind, "명칭 변경");
  assert.equal(
    resolveArea(
      { sido: "경기", sigungu: "가람시", address: "테스트" },
      changed.next.zones,
    ),
    "hot",
  );
  assert.equal(
    resolveArea(
      { sido: "경기", sigungu: "구리시", address: "테스트" },
      changed.next.zones,
    ),
    null,
  );
});
test("a failed directory check preserves geography and timestamps while unrelated updates still succeed", async () => {
  const broken = await checkPolicy(notice, {
    now,
    record: true,
    directoryReader: async () => {
      throw new Error("법정동코드 압축 파일 손상");
    },
    get: sources({ [zoneSource]: region.replace("구리시", "남양주시") }),
  });
  assert.deepEqual(broken.failedSections, ["districts"]);
  assert.deepEqual(broken.next.zones, notice.zones);
  assert.deepEqual(broken.next.history, notice.history);
  assert.notEqual(broken.next.stress.checkedAt, notice.stress.checkedAt);
  assert.match(broken.summary, /법정동코드 압축 파일 손상/);
});
test("same live lists and rounded product rates produce no daily commit", async () => {
  const result = await checkPolicy(notice, { now, get: sources() });
  assert.deepEqual(result.errors, []);
  assert.equal(result.changed, false);
  assert.deepEqual(result.next, notice);
  const refresh = await checkPolicy(notice, {
    now: now + 7 * 86400_000,
    get: sources(),
  });
  assert.ok(refresh.changed);
  assert.deepEqual(refresh.next.history, notice.history);
  assert.equal(
    refresh.next.stress.checkedAt,
    new Date(now + 7 * 86400_000).toISOString(),
  );
  assert.equal(stale(notice.zones.checkedAt, now + 14 * 86400_000), true);
});
test("a new designation or release changes the matching district only", async () => {
  const html = region
    .replace("구리시", "남양주시")
    .replace(
      "</ul></div>",
      "</ul><h2>조정대상지역</h2><ul><li>(부산) 해운대구 (1개 지역)</li></ul></div>",
    );
  const result = await checkPolicy(notice, {
    now,
    get: sources({ [zoneSource]: html }),
  });
  assert.deepEqual(result.errors, []);
  assert.ok(result.changed);
  assert.equal(result.next.history.entries.length, 1);
  const [entry] = result.next.history.entries;
  assert.deepEqual(entry.before.zones, notice.zones);
  assert.deepEqual(entry.after.zones, result.next.zones);
  assert.equal("history" in entry.before, false);
  assert.match(result.summary, /신규 지정/);
  const repeated = await checkPolicy(result.next, {
    now: now + 10000,
    get: sources({ [zoneSource]: html }),
    record: true,
  });
  assert.equal(repeated.next.history.entries.length, 1);
  const reversed = await checkPolicy(repeated.next, {
    now: now + 20000,
    get: sources(),
  });
  assert.equal(reversed.next.history.entries.length, 2);
  assert.deepEqual(reversed.next.history.entries[1], entry);
  assert.deepEqual(
    reversed.next.history.entries[0].before.zones.hot,
    entry.after.zones.hot,
  );
  const area = (sido: string, sigungu: string) =>
    resolveArea({ sido, sigungu, address: "주소" }, result.next.zones);
  assert.equal(area("경기도", "남양주시"), "hot");
  assert.equal(area("경기", "구리시"), "metro");
  assert.equal(area("부산광역시", "해운대구"), "regulated");
  assert.equal(area("부산광역시", ""), null);
  assert.equal(area("부산", "남구"), "local");
  assert.equal(area("경기", "성남시 분당구"), "hot");
  const limits = mortgage(
    { ...homeExample, area: area("부산", "해운대구")!, rateType: "variable" },
    notice.stress,
    notice.credit,
  ).result!;
  assert.deepEqual([limits.ltv, limits.dti, limits.stress], [40, 50, 3]);
});
test("an invented district or a truncated whole-province notice cannot change the last verified limit", async () => {
  for (const text of ["가상구(1개 지역)", "강남구(1개 지역)"]) {
    const result = await checkPolicy(notice, {
      now,
      record: true,
      get: sources({
        [zoneSource]: region.replace("전 지역(25개 자치구)", text),
      }),
    });
    assert.deepEqual(result.failedSections, ["zones"]);
    assert.deepEqual(result.next.zones, notice.zones);
    assert.deepEqual(result.next.history, notice.history);
    assert.deepEqual(result.changes, []);
    const area = resolveArea(
      { sido: "서울", sigungu: "마포구", address: "서울 마포구" },
      result.next.zones,
    );
    assert.equal(area, "hot");
    assert.equal(
      mortgage(
        {
          ...homeExample,
          area: area!,
          price: 8e8,
          income: 15e7,
          first: false,
          rateType: "fixed",
        },
        notice.stress,
        notice.credit,
      ).result?.amount,
      320_000_000,
    );
  }
});
test("whole provinces and cities are compared by district, with no false change on relisting", async () => {
  const wards =
    "종로구 중구 용산구 성동구 광진구 동대문구 중랑구 성북구 강북구 도봉구 노원구 은평구 서대문구 양천구 강서구 구로구 금천구 영등포구 동작구 관악구 서초구 강남구 송파구 강동구 마포구".split(
      " ",
    );
  const listed = (n: number) =>
    region.replace(
      "전 지역(25개 자치구)",
      wards.slice(0, n).join(", ") + "(" + n + "개 자치구)",
    );
  assert.deepEqual(validateZoneChange(notice.zones, parseZones(listed(25))), {
    added: [],
    removed: [],
  });
  const same = await checkPolicy(notice, {
    now,
    get: sources({ [zoneSource]: listed(25) }),
  });
  assert.deepEqual(same.errors, []);
  assert.deepEqual(same.changes, []);
  const changed = await checkPolicy(notice, {
    now,
    get: sources({ [zoneSource]: listed(24) }),
  });
  assert.deepEqual(changed.errors, []);
  assert.equal(changed.changes.length, 1);
  assert.equal(changed.changes[0].label, "서울 마포구");
  assert.equal(changed.changes[0].delta, "지정 해제");
  const whole = parseZones(
    region
      .replace("성남시 분당구·수정구·중원구", "성남시")
      .replace("15개", "13개"),
  );
  assert.deepEqual(validateZoneChange(notice.zones, whole), {
    added: [],
    removed: [],
  });
  assert.throws(() =>
    validateZoneChange(
      { ...notice.zones, regulated: ["대전"] },
      { ...notice.zones, regulated: ["대전 유성구"] },
    ),
  );
  assert.throws(() =>
    validateZoneChange(notice.zones, {
      ...notice.zones,
      regulated: ["서울 가상구"],
    }),
  );
});
test("reject empty, truncated, partial, duplicate and unsupported region lists", () => {
  for (const input of [
    "",
    region.replace("15개", "16개"),
    region.replace("전 지역(25개 자치구)", "가상구(1개 지역)"),
    region.replace("(서울) 전 지역(25개 자치구)", "(부산) 전역(15개 지역)"),
    region.replace(
      "(서울) 전 지역(25개 자치구)",
      "(충북) 청주시 미상구(1개 지역)",
    ),
    region.replace("구리시", "성남시"),
    region.replace("구리시", "광명시"),
    region.replace("광명시", "광명시 일부"),
    region.replace("동탄구", "동탄동"),
    region.replace("조정대상지역 및", "미확인"),
  ])
    assert.throws(() => parseZones(input));
  assert.throws(() =>
    validateZoneChange(notice.zones, { hot: ["경기 구리시"], regulated: [] }),
  );
});
test("latest relevant FSC release is discovered by numeric ID and checked against the bank", async () => {
  const newer = index.replace("88341", "88900") + index;
  const next = await checkPolicy(notice, {
    now,
    get: sources({ index: newer, [fscSource(88900)]: release }),
  });
  assert.equal(next.next.stress.fscId, 88900);
  assert.throws(() =>
    releaseIds(index.replace("/no010101/", "https://example.org/"), 88341),
  );
  assert.throws(() =>
    parseRelease(release.replace("70% 이상", "80% 이상"), today),
  );
  assert.throws(() => parseRelease(release, "2027-07-01"));
});
test("only a current notice can change rates, starting at midnight Korea time", async () => {
  const before = bank.replace(history([row]), history([row, future]));
  assert.equal(parseBank(before, "2026-12-31").capital, 3);
  const upcoming = before
    .replace("2026. 06. 30.", "2026. 12. 31.")
    .replace("3.0% 또는", "2.5% 또는")
    .replace("2.40%", "2.00%")
    .replace("1.80%", "1.50%")
    .replaceAll("1.20%", "1.00%")
    .replace("0.90%", "0.75%")
    .replace("0.60%", "0.50%");
  const get = sources({ [bankSource]: upcoming });
  const midnight = Date.parse("2026-12-31T15:00Z");
  const early = await checkPolicy(notice, { now: midnight - 1, get });
  assert.deepEqual(early.next.stress, notice.stress);
  const active = await checkPolicy(notice, { now: midnight, get });
  assert.deepEqual(active.errors, []);
  assert.equal(active.next.stress.capital.base, 2.5);
  assert.equal(active.next.stress.from, "2027-01-01");
  assert.equal(
    mortgage({ ...homeExample, rateType: "mixed" }, active.next.stress).result
      ?.assessedRate,
    6,
  );
});
test("bad upstream responses keep the affected section unchanged and flag review", async () => {
  for (const broken of [
    "",
    bank.replace("0.23%", "0.22%"),
    bank.replace("9년미만", "8년미만"),
    bank.replace("0.75% 또는", "0.5% 또는").replace("3.0% 또는", "1.0% 또는"),
    bank.replace(history([row]), history([row, row])),
    bank.replaceAll("06/30", "06/31"),
    bank.replaceAll("06/30", "06/29").replace("06. 30.", "06. 29."),
  ]) {
    const result = await checkPolicy(notice, {
      now,
      get: sources({
        [bankSource]: broken,
        [zoneSource]: region.replace("구리시", "남양주시"),
      }),
    });
    assert.equal(result.errors.length, 1);
    assert.deepEqual(result.next.stress, notice.stress);
    assert.ok(result.next.zones.hot.includes("경기 남양주시"));
  }
  const partial = await checkPolicy(notice, {
    now,
    get: sources({ [zoneSource]: "" }),
    record: true,
  });
  assert.equal(partial.errors.length, 1);
  assert.deepEqual(partial.next.zones, notice.zones);
  assert.notEqual(partial.next.stress.checkedAt, notice.stress.checkedAt);
});
test("the checked-in dataset drives the production loan calculator", () => {
  const { zones, stress } = current;
  assert.deepEqual(validateZoneChange(zones, zones), {
    added: [],
    removed: [],
  });
  for (const [key, expected] of districtDesignations(zones)) {
    const [sido, ...parts] = key.split(" ");
    const sigungu = parts.join(" ");
    const resolved = resolveArea({ address: key, sido, sigungu });
    assert.equal(resolved, expected, key);
  }
  for (const area of ["hot", "local"] as const) {
    const rule = area === "hot" ? stress.capital : stress.local;
    for (const rateType of ["variable", "mixed", "periodic"] as const) {
      for (const [index, periodYears] of [5, 9, 15].entries()) {
        const r = mortgage({
          ...homeExample,
          area,
          rateType,
          periodYears,
        }).result!;
        const factor = rateType === "variable" ? 100 : rule[rateType][index];
        assert.equal(
          r.stress,
          Math.round((rule.base * rule.basic * factor) / 100 + 1e-8) / 100,
        );
        assert.equal(r.loan.rate, homeExample.rate);
      }
    }
  }
});
