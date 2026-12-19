import type { Mortgage } from "./mortgage";

// 금융위원회 2026.12.10 보도자료 표 1(현행) 및 표 2. 단위는 %p와 %.
export const stressPolicy = {
  label: "2026년 하반기",
  from: "2026-07-01T00:00:00+09:00",
  until: "2027-01-01T00:00:00+09:00",
  source: "https://m.korea.kr/briefing/pressReleaseView.do?newsId=156793168",
  capital: {
    name: "수도권·규제지역",
    stage: 3,
    base: 3,
    basic: 100,
    mixed: [80, 60, 40],
    periodic: [40, 30, 20],
  },
  local: {
    name: "지방 비규제지역",
    stage: 2,
    base: 1.5,
    basic: 50,
    mixed: [60, 40, 20],
    periodic: [30, 20, 10],
  },
} as const;

export function withinStressWindow(now = Date.now()) {
  return (
    now >= Date.parse(stressPolicy.from) && now < Date.parse(stressPolicy.until)
  );
}

export const rateTypes = {
  fixed: "전 기간 고정금리",
  variable: "변동형",
  mixed: "혼합형",
  periodic: "주기형",
} as const;
export type RateType = keyof typeof rateTypes;

export function hasRatePeriod(type: RateType) {
  return type === "mixed" || type === "periodic";
}

export function rateDescription(s: Mortgage) {
  if (s.rateType === "mixed") return `혼합형 · 최초 ${s.periodYears}년 고정`;
  if (s.rateType === "periodic") return `주기형 · ${s.periodYears}년마다 변경`;
  return rateTypes[s.rateType];
}

export function stressFor(s: Mortgage) {
  if (s.address && !s.address.resolved) return null;
  if (
    !Number.isInteger(s.years) ||
    s.years < 1 ||
    s.years > (s.area === "local" ? 50 : 30)
  )
    return null;
  const rule = s.area === "local" ? stressPolicy.local : stressPolicy.capital;
  let weight: number;
  if (s.rateType === "fixed") weight = 0;
  else if (s.rateType === "variable") weight = 100;
  else {
    const period = s.periodYears;
    if (!Number.isFinite(period) || period <= 0 || period > s.years)
      return null;
    // A full-term fix never reprices. For shorter fixes the 5-year floor
    // precedes the 30%, 50% and 70% bands, even on short loans.
    if (period === s.years) weight = 0;
    else if (period < 5) weight = 100;
    else if (period * 10 >= s.years * 7) weight = 0;
    else {
      const band =
        period * 10 < s.years * 3 ? 0 : period * 10 < s.years * 5 ? 1 : 2;
      weight = rule[s.rateType][band];
    }
  }
  const automatic = (rule.base * rule.basic * weight) / 10000;
  const override = s.rateType === "fixed" ? null : s.stressOverride;
  const applied = override ?? automatic;
  const assessedRate = Number((s.rate + applied).toFixed(10));
  return {
    rule,
    weight,
    automatic,
    applied,
    assessedRate,
    manual: override !== null,
  };
}
