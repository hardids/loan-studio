import type { Mortgage } from "./mortgage";

import policy from "./policy.json" with { type: "json" };
import { bankSource, fscSource, koreaDate, premium } from "./policyRules.ts";

const current = policy.stress;
export type StressRules = typeof current;
function periodLabel(from: string, through: string) {
  if (from.slice(0, 4) === through.slice(0, 4)) {
    const year = from.slice(0, 4) + "년 ";
    if (from.endsWith("-01-01") && through.endsWith("-06-30"))
      return year + "상반기";
    if (from.endsWith("-07-01") && through.endsWith("-12-31"))
      return year + "하반기";
  }
  return from + " ~ " + through;
}
export const stressPolicy = {
  ...current,
  label: periodLabel(current.from, current.through),
  source: bankSource,
  fscSource: fscSource(current.fscId),
};

export function withinStressWindow(now = Date.now(), rules = current) {
  const day = koreaDate(now);
  return day >= rules.from && day <= rules.through;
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

export function stressFor(s: Mortgage, rules = current) {
  if (s.address && !s.address.resolved) return null;
  if (
    !Number.isInteger(s.years) ||
    s.years < 1 ||
    s.years > (s.area === "local" ? 50 : 30)
  )
    return null;
  const rule =
    s.area === "local"
      ? { ...rules.local, name: "지방 비규제지역" }
      : { ...rules.capital, name: "수도권·규제지역" };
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
  const automatic = premium(rule.base, rule.basic, weight);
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
