import test from "node:test";
import assert from "node:assert/strict";
import history from "./fixtures/2026h2.json" with { type: "json" };
import { credit, needsCreditCheck, purchaseLimits } from "../src/credit.ts";
import { homeExample, mortgage } from "../src/mortgage.ts";
import { supervisors } from "../src/creditSources.ts";
import {
  parseAnnex,
  parseBands,
  parseGuidance,
  guidanceDetail,
  guidanceIds,
  combineCredit,
} from "../scripts/credit.mjs";
import { checkPolicy } from "../scripts/update-policy.mjs";

const today = "2026-12-19";
const now = Date.parse(today + "T10:00:00+09:00");
const reference = history.credit;

// Synthetic amendments. Deliberately differ from the deployed percentages.
function annex(index: number) {
  return [
    "<별표" +
      supervisors[index].annex +
      "> 주택 관련 담보대출 등에 대한 리스크관리기준",
    "세대 구성원 모두가 과거에 나목에 따른 주택을 소유한 사실이 없는 자를 말한다",
    "신규 주택담보대출 취급시 담보인정비율을 65%(규제지역의 경우 50%) 이내",
    "생애최초주택구매자의 주택구입목적 주택담보대출의 경우에는 담보인정비율을 85% 이내에서 취급할 수 있다. 다만, 이 경우 주택담보대출금액은 5억원을 초과할 수 없다",
    "구분 투기지역 투기과열지구 조정대상지역1) 수도권1)2) 총부채상환비율 35% 이내 35% 이내 45% 이내 55% 이내",
    "주:1) 해당 지역 소재의 아파트(주상복합아파트 포함)담보대출에 적용 2)투기지역, 투기과열지구 및 조정대상지역을 제외한 수도권에 한함",
    "생애최초주택구매자 및 규제지역 내 서민ㆍ실수요자의 주택구입목적 주택담보대출을 취급하는 경우 총부채상환비율 58% 이내",
    "총대출액이 1억원을 초과(대출 신청금액 포함, 한도대출의 경우 한도금액 기준)하는 차주에 대해 가계대출을 취급하는 경우, 총부채원리금상환비율이 " +
      (index ? 48 : 38) +
      "%를 초과하지 않는 범위",
  ].join("\n");
}
const instruction = [
  "주택담보대출에 대한 리스크관리 기준",
  "(4) 생애최초 요건 합리화 관련",
  "□ (적용대상) 주택을 구입하기 위한 목적으로 주택담보대출을 받는 全 금융권(새마을금고 포함)의 가계차주",
  "ㅇ (주택구입목적) 소유권보존등기 또는 소유권이전등기일로부터 3개월 이내에 그 주택에 대해 실행된 대출뿐만 아니라,",
  "- 분양주택에 대한 중도금·잔금대출과 재건축·재개발주택에 대한 이주비대출, 추가분담금에 대한 중도금·잔금대출 포함",
  "□ (규제내용)",
  "금융회사는 차주의 생애최초주택구매자 해당 여부를 심사 시 세대 구성원 전원의 주택 소유 이력이 없음을 확인한다.",
  "나｢가계부채 관리방안｣",
  "온라인투자연계금융업 주택가격(시가) 3억원이하 3억원초과 주담대최대한도 2억원 1억원※",
  "주택구입목적 주택담보대출의 여신한도 제한 □(적용대상) 수도권·규제지역 全금융권",
  "수도권·규제지역 내 소재 주택에 대한 구입목적 주택담보대출의 최대한도를 차등 적용",
  "주택가격(시가) 12억원 이하 12억원 초과~22억원 이하 22억원 초과 주담대 최대한도 7억원 3.5억원 1억원※",
  "규제지역 소재 주택을 담보로 주택담보대출 취급시 강화된 LTV 규제비율 적용 (50% 이내 → 35% 이내)",
  "수도권·규제지역 소재 주택에 대해 생애최초주택담보대출을 취급시 강화된 LTV 규제비율 적용 (85% 이내 → 68% 이내)",
  "수도권·규제지역 내 소재의 주택을 구입한 차주에 대해 주택담보대출 실행일로부터 4개월 이내 전입의무 부여",
  "시행기간 및 경과조치",
  "주택구입목적 주택담보대출의 여신한도 제한 조치는 '26.10.16일부터 시행",
  "생애최초 요건 합리화 관련 조치는 '26.9.1일부터 시행",
  "가계대출 추가관리방안 신규 행정지도 시행일('26.9.8.)",
  "가계대출 관리 강화 방안 신규 행정지도 시행일('26.8.20.)",
].join("\n");
const amended = () => ({
  guidance: {
    source: reference.guidance,
    values: parseGuidance(instruction, today),
  },
  editions: supervisors.map(({ annex: table }, i) => ({
    source: reference.laws[i],
    values: parseAnnex(annex(i), table),
  })),
});
function proposed() {
  const { guidance, editions } = amended();
  return combineCredit(guidance, editions, reference);
}

test("all five annexes plus in-force FSC overrides control underwriting, not promotional figures", () => {
  const updated = { ...proposed(), checkedAt: new Date(now).toISOString() };
  assert.deepEqual(updated.dsr, { bank: 38, other: 48 });
  assert.deepEqual(updated.ltv, {
    ordinary: 65,
    regulated: 35,
    firstLocal: 85,
    firstMetro: 68,
  });
  assert.deepEqual(updated.dti, {
    hot: 35,
    regulated: 45,
    metro: 55,
    first: 58,
  });
  assert.equal(updated.first.moveInMonths, 4);
  assert.equal(updated.first.youth, false);
  const quote = (patch: Partial<typeof homeExample>) =>
    mortgage(
      { ...homeExample, income: 5e8, price: 11e8, ...patch },
      history.stress,
      updated,
    ).result!;
  assert.equal(quote({}).amount, 385e6);
  assert.equal(quote({ area: "regulated" }).dti, 45);
  assert.equal(quote({ area: "metro" }).ltv, 65);
  const first = quote({ sector: "other", first: true });
  assert.deepEqual(
    [first.ltv, first.dti, first.dsr, first.amount],
    [68, 58, 48, 500e6],
  );
  assert.equal(quote({ first: true, area: "local" }).amount, 5e8);
  assert.equal(quote({ area: "local" }).propertyCap, null);
  assert.equal(quote({ apartment: false, area: "metro" }).dti, null);
  assert.equal(quote({ apartment: false, area: "hot" }).dti, 35);
  for (const [appraisal, amount] of [
    [12e8, 7e8],
    [12e8 + 1, 3.5e8],
    [22e8, 3.5e8],
    [22e8 + 1, 1e8],
  ])
    assert.equal(quote({ appraisal }).propertyCap, amount);
  assert.equal(quote({ first: true, appraisal: 22e8 }).amount, 3.5e8);
  assert.ok(
    quote({ income: 50e6 }).dsrMax <
      quote({ income: 50e6, sector: "other" }).dsrMax,
  );
});

test("additional price bands work, gaps, unexpected units, duplicates and missing limits fail", () => {
  const a = "8억원이하8억원초과~15억원이하15억원초과~25억원이하25억원초과";
  const b = "6억원5억원4억원2억원";
  assert.equal(parseBands(a, b).length, 4);
  for (const [labels, values] of [
    [a.replace("8억원초과", "7억원초과"), b],
    [a.replace("25억원초과", "26억원초과"), b],
    [a, b.slice(3)],
    [a, b.replace("5억원", "7억원")],
    [a.replace("15억원", "15만원"), b],
  ])
    assert.throws(() => parseBands(labels, values));
  assert.throws(() => parseGuidance(instruction + instruction, today));
  assert.throws(() =>
    parseGuidance(
      instruction.replace("확인한다", "확인한다. 소득 1억원 미만"),
      today,
    ),
  );
  assert.throws(() =>
    parseGuidance(instruction.replace("26.10.16", "27.1.1"), today),
  );
  assert.throws(() => parseAnnex(annex(0).replace("35%", "101%"), 6));
  assert.throws(() => parseAnnex(annex(0).replace("수도권1)2)", "수도권"), 6));
});

test("the regulator listing uses active notices and rejects untrusted links or malformed dates", () => {
  const title = "주택담보대출에 대한 리스크관리 기준";
  const item = { postNo: 9999, title, addFild4: "시행중" };
  const list = JSON.stringify({
    recordsFiltered: 2,
    data: [item, { ...item, postNo: 8888, addFild4: "폐지" }],
  });
  assert.deepEqual(guidanceIds(list), [9999]);
  const html =
    "<table><tr><th>시행여부</th><td>시행중</td></tr></table><p>" +
    title +
    " [유효기간] '26.8.31.부터 ‘27.2.28까지</p>" +
    '<a href="/fsc_new/file/displayFile.do?filePath=/2026/08/28&orgFileName=' +
    title +
    "&nbsp;행정지도.pdf&sysFileName=" +
    "a".repeat(32) +
    '.pdf"></a>';
  const ok = html.replace("&nbsp;", " ");
  const result = guidanceDetail(ok, 9999);
  assert.equal(result.from, "2026-08-31");
  assert.equal(result.through, "2027-02-28");
  assert.throws(() => guidanceDetail(ok.replace("27.2.28", "27.2.29"), 9999));
  assert.throws(() =>
    guidanceDetail(ok.replace("/fsc_new", "https://example.org/fsc_new"), 9999),
  );
  assert.throws(() => guidanceDetail(ok.replace("시행중", "폐지"), 9999));
  assert.equal(
    needsCreditCheck(Date.parse("2027-02-28T14:59:59Z"), {
      ...reference,
      checkedAt: "2027-02-28T00:00Z",
    }),
    false,
  );
  assert.equal(
    needsCreditCheck(Date.parse("2027-02-28T15:00Z"), {
      ...reference,
      checkedAt: "2027-02-28T00:00Z",
    }),
    true,
  );
});

test("the complete eligibility section, including scope, examples and the PDF footer, must be understood", () => {
  const actual = instruction.replace(
    "이력이 없음을 확인한다.",
    [
      "이력(분양권 및 재건축 또는 재개발 지분 등 포함)이 없음을 확인하되,",
      "ㅇ 차주가 ｢청년미래보금자리론｣ 대출을 취급하여 구입한 주택이 있는 경우 해당 주택의 소유이력 예외 인정이 가능하며,",
      "ㅇ 그 외 불가피한 사유*가 있는 경우, 금융회사 여신심사위원회 심사를 거쳐 주택소유이력의 예외 인정이 가능",
      "* (예) 미성년 당시 주택 지분 상속 등",
      "fsc0703/2026-08-28 10:01/문서보안을생활화합시다. -5-",
    ].join("\n"),
  );
  // The effective-date section also mentions the same title before the next plan.
  const result = parseGuidance(actual + " 나｢가계부채 관리방안｣", today).first;
  assert.deepEqual(
    [result.rights, result.youth, result.review, result.inherited],
    [true, true, true, true],
  );
  assert.equal(
    parseGuidance(
      actual.replace("* (예) 미성년 당시 주택 지분 상속 등", ""),
      today,
    ).first.inherited,
    false,
  );
  for (const altered of [
    actual.replace("가계차주", "기혼 가계차주"),
    actual.replace("해당 주택의", "2년 이상 거주한 해당 주택의"),
    actual.replace("상속 등", "상속 등. 만 39세 이하만 가능"),
    actual.replace("-5-", "-5- 추가 조건 적용"),
    actual.replace("없음을", "있음을"),
  ])
    assert.throws(() => parseGuidance(altered, today), /생애최초/);
});
test("new eligibility clauses cannot be silently recorded as a successful guidance update", async () => {
  for (const phrase of [
    "단, 차주가 만 39세 이하인 경우로 한정한다.",
    "기혼자에 한하여 적용한다.",
    "주택을 2년 이상 보유해야 한다.",
    "소득 1억원 미만에 적용한다.",
  ]) {
    const candidate = instruction.replace("확인한다.", "확인한다. " + phrase);
    const result = await checkPolicy(history, {
      now,
      record: true,
      get: async () => {
        throw new Error("offline");
      },
      creditReader: async () => {
        const { guidance, editions } = amended();
        guidance.source = { ...guidance.source, id: guidance.source.id + 1 };
        guidance.values = parseGuidance(candidate, today);
        return combineCredit(guidance, editions, reference);
      },
    });
    assert.ok(result.failedSections.includes("credit"), phrase);
    assert.match(result.errors.join(" "), /생애최초/);
    assert.deepEqual(result.next.credit, reference);
    assert.deepEqual(result.next.history, history.history);
    assert.deepEqual(result.changes, []);
  }
});
test("inconsistent lender groups and superseded guidance fail closed", () => {
  for (const mutate of [
    (x: ReturnType<typeof amended>) => x.editions[3].values.dsr++,
    (x: ReturnType<typeof amended>) => x.editions[2].values.dti.first++,
    (x: ReturnType<typeof amended>) => x.guidance.values.original++,
    (x: ReturnType<typeof amended>) =>
      (x.editions[0].source = { ...x.editions[0].source, revision: 1 }),
    (x: ReturnType<typeof amended>) => x.editions.pop(),
  ]) {
    const pair = amended();
    mutate(pair);
    assert.throws(() => combineCredit(pair.guidance, pair.editions, reference));
  }
});

test("credit commits independently, failed retrieval never refreshes the affected timestamp", async () => {
  const get = async () => {
    throw new Error("offline");
  };
  const failed = await checkPolicy(history, { get, now, record: true });
  assert.deepEqual(failed.next, history);
  assert.equal(failed.changed, false);
  assert.equal(failed.errors.length, 4);
  assert.deepEqual(failed.failedSections, [
    "districts",
    "zones",
    "stress",
    "credit",
  ]);
  assert.deepEqual(failed.next.history, history.history);
  const changed = await checkPolicy(history, {
    get,
    now,
    creditReader: async () => proposed(),
  });
  assert.ok(changed.changed);
  assert.equal(changed.errors.length, 3);
  assert.deepEqual(changed.failedSections, ["districts", "zones", "stress"]);
  assert.equal(changed.next.history.entries.length, 1);
  assert.deepEqual(
    changed.next.history.entries[0].after.stress,
    history.stress,
  );
  assert.ok(
    changed.changes.every(
      (row: { group: string }) => !row.group.includes("스트레스"),
    ),
  );
  assert.equal(changed.next.credit.ltv.regulated, 35);
  assert.deepEqual(changed.next.stress, history.stress);
  assert.deepEqual(changed.next.zones, history.zones);
  assert.match(changed.summary, /은행 38%/);
});

test("every published market value boundary is inclusive and each active percentage is wired", () => {
  for (const [i, b] of credit.bands.entries()) {
    if (b.through === null) continue;
    assert.equal(
      purchaseLimits({ ...homeExample, appraisal: b.through }).propertyCap,
      b.amount,
    );
    assert.equal(
      purchaseLimits({ ...homeExample, appraisal: b.through + 1 }).propertyCap,
      credit.bands[i + 1].amount,
    );
  }
  for (const area of ["hot", "regulated", "metro", "local"] as const)
    for (const sector of ["bank", "other"] as const)
      for (const first of [true, false]) {
        const result = mortgage({
          ...homeExample,
          area,
          sector,
          first,
        }).result!;
        assert.equal(result.dsr, credit.dsr[sector]);
        assert.equal(
          result.dti,
          area === "local" ? null : first ? credit.dti.first : credit.dti[area],
        );
        assert.equal(
          result.ltv,
          first
            ? area === "local"
              ? credit.ltv.firstLocal
              : credit.ltv.firstMetro
            : area === "local" || area === "metro"
              ? credit.ltv.ordinary
              : credit.ltv.regulated,
        );
      }
});
