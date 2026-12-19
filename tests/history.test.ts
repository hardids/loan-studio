import test from "node:test";
import assert from "node:assert/strict";
import reference from "./fixtures/2026h2.json" with { type: "json" };
import live from "../src/policy.json" with { type: "json" };
import { compareRules, snapshot, type Revision } from "../src/policyHistory.ts";
import { limitChange, limitWithRules } from "../src/historyImpact.ts";
import { homeExample } from "../src/mortgage.ts";

function example(): Revision {
  return {
    at: "2026-12-20T15:10:00Z",
    before: snapshot(reference),
    after: snapshot(reference),
  };
}

test("timestamps, notice IDs, revisions, dates, region ordering and unchanged rate bands are not amendments", () => {
  const { before, after } = example();
  after.zones.hot.reverse();
  after.credit.checkedAt = "2026-12-20T00:00:00Z";
  after.credit.guidance.id++;
  after.credit.laws[0].revision++;
  after.stress.from = "2027-01-01";
  after.stress.through = "2027-06-30";
  after.stress.fscId++;
  after.credit.bands.unshift({ through: 10e8, amount: 6e8 });
  assert.deepEqual(compareRules(before, after), []);
});
test("numeric and categorical changes use points, won, months, and disclosure wording", () => {
  const { before, after } = example();
  after.credit.ltv.regulated = 35;
  after.credit.ltv.firstLocal = 75;
  after.credit.dsr.bank = 44;
  after.credit.dti.hot = 45;
  after.credit.dti.first = 55;
  after.credit.first.moveInMonths = 4;
  after.credit.first.review = false;
  after.credit.first.cap = 4.5e8;
  after.stress.local.base = 1.6;
  after.stress.capital.periodic[1] = 35;
  after.stress.local.stage = 3;
  const rows = compareRules(before, after);
  const delta = (label: string) => rows.find((x) => x.label === label)?.delta;
  assert.equal(delta("일반 · 규제지역"), "−5%p");
  assert.equal(delta("지방 비규제지역 LTV"), "−5%p");
  assert.equal(delta("은행권"), "+4%p");
  assert.equal(delta("투기과열지구"), "+5%p");
  assert.equal(delta("DTI 적용 대상 우대율"), "−5%p");
  assert.equal(delta("우대 상한"), "−1억 5,000만 원");
  assert.equal(delta("수도권·규제지역 전입 기한"), "−2개월");
  assert.equal(delta("불가피한 사유에 대한 예외 심사"), "문구 삭제");
  assert.equal(delta("단계"), "+1단계");
  assert.equal(delta("기준 스트레스 금리"), "+0.1%p");
  assert.equal(delta("변동형 가산금리"), "+0.05%p");
  assert.equal(delta("주기형 · 30% 이상 50% 미만 적용 비율"), "+5%p");
  assert.equal(delta("주기형 · 30% 이상 50% 미만 가산금리"), "+0.15%p");
  assert.equal(delta("주기형 · 30% 미만 가산금리"), "+0.01%p");
});
test("a threshold shift and an extra price band are compared over common price intervals", () => {
  const { before, after } = example();
  after.credit.bands = [
    { through: 10e8, amount: 6e8 },
    { through: 18e8, amount: 5e8 },
    { through: 25e8, amount: 4e8 },
    { through: null, amount: 1.5e8 },
  ];
  assert.deepEqual(
    compareRules(before, after).map((r) => [r.label, r.delta]),
    [
      ["10억 원 초과 ~ 15억 원 이하", "−1억 원"],
      ["15억 원 초과 ~ 18억 원 이하", "+1억 원"],
      ["25억 원 초과", "−5,000만 원"],
    ],
  );
});
test("one district changing category is a single row and address impacts are calculated independently", () => {
  const entry = example();
  entry.after.zones.hot = entry.after.zones.hot.filter(
    (n) => !["경기 구리시", "경기 하남시"].includes(n),
  );
  entry.after.zones.hot.push("경기 남양주시");
  entry.after.zones.regulated.push("경기 하남시");
  const delta = compareRules(entry.before, entry.after);
  assert.deepEqual(
    delta.map((c) => c.delta),
    ["지정 해제", "신규 지정", "유형 변경"],
  );
  const s = {
    ...homeExample,
    income: 5e8,
    address: { resolved: true, label: "주소", district: "경기도 구리시" },
  };
  assert.equal(limitChange(s, entry)?.delta, "+2억 4,000만 원");
  assert.equal(
    limitChange({ ...s, address: undefined, manualArea: true }, entry)?.delta,
    "동일",
  );
  assert.equal(
    limitWithRules(
      { ...s, address: { ...s.address, resolved: false } },
      entry.before,
    ),
    null,
  );
  assert.equal(limitChange({ ...s, income: 0 }, entry), null);
  assert.equal(s.area, "hot");
});
test("DSR assessment changes affect estimates while a bank quote stays fixed", () => {
  const entry = example();
  entry.after.stress.capital.base = 4;
  const s = {
    ...homeExample,
    price: 12e8,
    income: 5e7,
    rateType: "variable" as const,
  };
  assert.equal(limitChange(s, entry)?.direction, "down");
  assert.equal(
    limitChange({ ...s, stressOverride: 1.2 }, entry)?.delta,
    "동일",
  );
});
test("saved revisions contain real changes, in reverse order, without nested history", () => {
  const entries: Revision[] = live.history.entries;
  entries.forEach((entry, i) => {
    assert.ok(compareRules(entry.before, entry.after).length > 0);
    assert.deepEqual(Object.keys(entry.after).sort(), [
      "credit",
      "stress",
      "zones",
    ]);
    assert.deepEqual(Object.keys(entry.before).sort(), [
      "credit",
      "stress",
      "zones",
    ]);
    if (i) assert.ok(entry.at < entries[i - 1].at);
  });
});
