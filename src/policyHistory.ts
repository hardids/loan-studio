import {
  premium,
  bankSource,
  fscSource,
  lastCheck,
  zoneSource,
} from "./policyRules.ts";
import { guidancePage, lawPdf, supervisors } from "./creditSources.ts";
import { korean } from "./loan.ts";
import { absoluteDifference, fmt } from "./decimal.ts";
import type { CreditRules } from "./credit.ts";
import type { StressRules } from "./stress.ts";
import type { zones } from "./address.ts";
import { districtDesignations } from "./districts.ts";

export type Rules = {
  zones: typeof zones;
  stress: StressRules;
  credit: CreditRules;
};
export type Revision = { at: string; before: Rules; after: Rules };
export type Change = {
  group: string;
  label: string;
  before: string;
  after: string;
  delta: string;
  direction?: "up" | "down";
};

const recorded = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
export const stamp = (date: string) =>
  lastCheck(date) + " " + recorded.format(new Date(date));

export const historyHash = (at?: string) =>
  "#policy-history" + (at ? "-" + at : "");

export function revisionSources({ stress, credit }: Rules, rows: Change[]) {
  const links: { name: string; url: string }[] = [];
  const groups = rows.map((row) => row.group);
  if (groups.includes("규제지역"))
    links.push({ name: "국토부 지정 현황", url: zoneSource });
  if (groups.some((name) => name.startsWith("스트레스")))
    links.push(
      { name: "금융위 스트레스 DSR", url: fscSource(stress.fscId) },
      { name: "은행연합회 공시", url: bankSource },
    );
  if (
    groups.some((name) => name !== "규제지역" && !name.startsWith("스트레스"))
  )
    links.push(
      { name: "금융위 행정지도", url: guidancePage(credit.guidance.id) },
      ...credit.laws.map((law, i) => ({
        name: supervisors[i].name,
        url: lawPdf(law.file),
      })),
    );
  return links;
}

export function numericChange(
  group: string,
  label: string,
  oldValue: number,
  newValue: number,
  unit: string,
): Change {
  const format = (value: number) =>
    unit === "원" ? korean(value) : fmt(value) + unit;
  return {
    group,
    label,
    before: format(oldValue),
    after: format(newValue),
    delta:
      newValue === oldValue
        ? "동일"
        : (newValue > oldValue ? "+" : "−") +
          (unit === "원"
            ? korean(Math.abs(newValue - oldValue))
            : absoluteDifference(oldValue, newValue) +
              (unit === "%" ? "%p" : unit)),
    direction:
      newValue === oldValue ? undefined : newValue > oldValue ? "up" : "down",
  };
}

function designation(type: "hot" | "regulated" | undefined) {
  if (type === "hot") return "투기과열지구";
  if (type === "regulated") return "조정대상지역";
  return "비규제지역";
}

function capChanges(
  previous: CreditRules["bands"],
  current: CreditRules["bands"],
) {
  // Compare the same property on both sides, even if price brackets split or merge.
  const points = [
    ...new Set(
      [...previous, ...current].flatMap((b) =>
        b.through === null ? [] : [b.through],
      ),
    ),
  ].sort((a, b) => a - b);
  const result: Change[] = [];
  let lower = 0;
  for (const upper of [...points, null]) {
    const cap = (bands: CreditRules["bands"]) =>
      bands.find((b) => b.through === null || b.through > lower)!.amount;
    const a = cap(previous),
      b = cap(current);
    const range = [
      lower ? korean(lower) + " 초과" : "",
      upper ? korean(upper) + " 이하" : "",
    ]
      .filter(Boolean)
      .join(" ~ ");
    if (a !== b) result.push(numericChange("시가별 한도", range, a, b, "원"));
    if (upper !== null) lower = upper;
  }
  return result;
}

export function compareRules(before: Rules, after: Rules) {
  const changes: Change[] = [];
  function add(group: string, label: string, a: number, b: number, unit = "%") {
    if (a !== b) changes.push(numericChange(group, label, a, b, unit));
  }
  const previous = districtDesignations(before.zones, after.zones.directory);
  const current = districtDesignations(after.zones);
  const keys = new Set([...previous.keys(), ...current.keys()]);
  for (const key of [...keys].sort()) {
    const a = designation(previous.get(key)),
      b = designation(current.get(key));
    if (a === b) continue;
    changes.push({
      group: "규제지역",
      label: key,
      before: a,
      after: b,
      delta:
        a === "비규제지역"
          ? "신규 지정"
          : b === "비규제지역"
            ? "지정 해제"
            : "유형 변경",
    });
  }
  const a = before.credit,
    b = after.credit;
  add("LTV", "일반 · 규제지역", a.ltv.regulated, b.ltv.regulated);
  add("LTV", "일반 · 비규제지역", a.ltv.ordinary, b.ltv.ordinary);
  add("DTI", "투기과열지구", a.dti.hot, b.dti.hot);
  add("DTI", "조정대상지역 아파트", a.dti.regulated, b.dti.regulated);
  add("DTI", "수도권 비규제 아파트", a.dti.metro, b.dti.metro);
  add("DSR", "은행권", a.dsr.bank, b.dsr.bank);
  add("DSR", "제2금융권", a.dsr.other, b.dsr.other);
  changes.push(...capChanges(a.bands, b.bands));
  const group = "생애최초";
  add(group, "수도권·규제지역 LTV", a.ltv.firstMetro, b.ltv.firstMetro);
  add(group, "지방 비규제지역 LTV", a.ltv.firstLocal, b.ltv.firstLocal);
  add(group, "DTI 적용 대상 우대율", a.dti.first, b.dti.first);
  add(group, "우대 상한", a.first.cap, b.first.cap, "원");
  add(
    "전입 요건",
    "수도권·규제지역 전입 기한",
    a.first.moveInMonths,
    b.first.moveInMonths,
    "개월",
  );
  for (const [key, label] of [
    ["rights", "보유 이력에 분양권·정비사업 지분 포함"],
    ["youth", "청년미래보금자리론 예외 심사"],
    ["review", "불가피한 사유에 대한 예외 심사"],
    ["inherited", "미성년 상속 예외 사례"],
    ["landPermit", "토지거래허가 대상 전입의무 예외"],
  ] as const) {
    if (a.first[key] === b.first[key]) continue;
    changes.push({
      group: key === "landPermit" ? "전입 요건" : group,
      label,
      before: a.first[key] ? "명시" : "미기재",
      after: b.first[key] ? "명시" : "미기재",
      delta: b.first[key] ? "문구 추가" : "문구 삭제",
    });
  }
  for (const region of ["capital", "local"] as const) {
    const old = before.stress[region],
      now = after.stress[region];
    const title =
      "스트레스 DSR · " + (region === "local" ? "지방 비규제" : "수도권·규제");
    add(title, "단계", old.stage, now.stage, "단계");
    add(title, "기준 스트레스 금리", old.base, now.base, "%p");
    add(title, "기본 적용 비율", old.basic, now.basic);
    add(
      title,
      "변동형 가산금리",
      premium(old.base, old.basic, 100),
      premium(now.base, now.basic, 100),
      "%p",
    );
    for (const type of ["mixed", "periodic"] as const) {
      for (const [i, range] of [
        "30% 미만",
        "30% 이상 50% 미만",
        "50% 이상 70% 미만",
      ].entries()) {
        const name = (type === "mixed" ? "혼합형" : "주기형") + " · " + range;
        add(title, name + " 적용 비율", old[type][i], now[type][i]);
        add(
          title,
          name + " 가산금리",
          premium(old.base, old.basic, old[type][i]),
          premium(now.base, now.basic, now[type][i]),
          "%p",
        );
      }
    }
  }
  return changes;
}

// Explicit selection keeps recursive history, addresses and borrower inputs out.
export function snapshot({ zones, stress, credit }: Rules): Rules {
  return structuredClone({ zones, stress, credit });
}
