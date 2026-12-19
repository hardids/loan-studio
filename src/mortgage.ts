import type { HousingAddress } from "./address";
import { budgetPrincipal, initial, LIMIT, schedule } from "./loan.ts";
import { stressFor, type StressRules, type RateType } from "./stress.ts";
export const areas = {
  metro: "수도권 비규제지역",
  hot: "투기과열지구",
  regulated: "조정대상지역 (투기과열지구 제외)",
  local: "지방 비규제지역",
} as const;
export type Mortgage = {
  sector: "bank" | "other";
  price: number;
  appraisal: number | null;
  area: keyof typeof areas;
  apartment: boolean;
  address?: HousingAddress;
  manualArea?: boolean;
  first: boolean;
  income: number;
  mortgageDebt: number;
  otherDebt: number;
  otherInterest: number | null;
  rate: number;
  years: number;
  rateType: RateType;
  periodYears: number;
  stressOverride: number | null;
};
export const homeExample: Mortgage = {
  sector: "bank",
  price: 800000000,
  appraisal: null,
  area: "hot",
  apartment: true,
  first: false,
  income: 70000000,
  mortgageDebt: 0,
  otherDebt: 0,
  otherInterest: null,
  rate: 4,
  years: 30,
  rateType: "fixed",
  periodYears: 5,
  stressOverride: null,
};
// A bank quote belongs to one product and property. Never carry it over
// when switching address, duration or rate conditions, including in A/B.
export function updateMortgage(
  s: Mortgage,
  patch: Partial<Mortgage>,
): Mortgage {
  const next = { ...s, ...patch };
  if (
    [
      "address",
      "area",
      "apartment",
      "sector",
      "rateType",
      "periodYears",
      "years",
      "rate",
    ].some((key) => Object.hasOwn(patch, key))
  )
    next.stressOverride = null;
  return next;
}
// 은행업감독규정 별표 6 제3장. 투기과열지구는 비아파트 주택도 적용.
export function dtiLimit(s: Mortgage) {
  if (s.area === "local" || (!s.apartment && s.area !== "hot")) return null;
  if (s.first || s.area === "metro") return 60;
  return s.area === "hot" ? 40 : 50;
}
function monthlyCapacity(income: number, percent: number, annualDebt: number) {
  return Math.max(0, Math.floor(((income * percent) / 100 - annualDebt) / 12));
}
export function mortgage(s: Mortgage, rules?: StressRules) {
  const local = s.area === "local";
  const dti = dtiLimit(s);
  const collateral = s.appraisal ?? s.price;
  const range = (n: number, min: number, max: number) =>
    Number.isFinite(n) && n >= min && n <= max;
  const errors: Partial<Record<keyof Mortgage, string>> = {};
  if (s.address && !s.address.resolved)
    errors.area = "검색한 주소의 지역을 확인해 주세요.";
  if (!range(s.price, 1, LIMIT) || !Number.isInteger(s.price))
    errors.price = "1원~1조 원의 매매가를 입력해 주세요.";
  if (
    s.appraisal !== null &&
    (!range(collateral, 1, LIMIT) || !Number.isInteger(collateral))
  )
    errors.appraisal = "유효한 담보평가액을 입력해 주세요.";
  if (!range(s.income, 1, LIMIT))
    errors.income = "인정 연소득을 입력해 주세요.";
  if (!range(s.mortgageDebt, 0, LIMIT))
    errors.mortgageDebt = "0 이상의 연간 원리금을 입력해 주세요.";
  if (!range(s.otherDebt, 0, LIMIT))
    errors.otherDebt = "0 이상의 연간 원리금을 입력해 주세요.";
  const otherInterest = dti !== null && s.otherDebt > 0 ? s.otherInterest : 0;
  if (otherInterest === null || !range(otherInterest, 0, s.otherDebt))
    errors.otherInterest = "기타 대출 원리금 중 이자만 입력해 주세요.";
  if (!range(s.years, 1, local ? 50 : 30) || !Number.isInteger(s.years))
    errors.years = local
      ? "1~50년 중 입력해 주세요."
      : "수도권·규제지역은 1~30년으로 입력해 주세요.";
  if (!range(s.rate, 0, 100)) errors.rate = "0~100% 사이로 입력해 주세요.";
  const pricing = stressFor(s, rules);
  if (!pricing && !errors.area && !errors.years)
    errors.periodYears = "0년보다 길고 상환 기간 이내인 값을 입력해 주세요.";
  if (pricing && !errors.rate && !range(pricing.applied, 0, 100 - s.rate)) {
    if (pricing.manual)
      errors.stressOverride =
        "0%p 이상, 약정금리와 합해 100% 이내로 입력해 주세요.";
    else errors.rate = "가산금리를 포함한 심사금리가 100%를 넘습니다.";
  }
  if (Object.keys(errors).length || !pricing || otherInterest === null)
    return { errors, result: null };
  const stress = pricing.applied;
  const regulated = s.area === "hot" || s.area === "regulated";
  const ltv = s.first ? (local ? 80 : 70) : regulated ? 40 : 70;
  const propertyCap = local
    ? s.first
      ? 600000000
      : null
    : collateral <= 1500000000
      ? 600000000
      : collateral <= 2500000000
        ? 400000000
        : 200000000;
  const dsr = s.sector === "bank" ? 40 : 50;
  const dsrDebt = s.mortgageDebt + s.otherDebt;
  const dtiDebt = s.mortgageDebt + otherInterest;
  const monthlyBudget = monthlyCapacity(s.income, dsr, dsrDebt);
  const dtiBudget =
    dti === null ? null : monthlyCapacity(s.income, dti, dtiDebt);
  // Stress applies only to DSR. DTI uses the contract rate.
  const assessedRate = pricing.assessedRate;
  const dsrMax = budgetPrincipal(monthlyBudget, assessedRate, s.years * 12);
  const dsrBeforeStress =
    stress === 0
      ? dsrMax
      : budgetPrincipal(monthlyBudget, s.rate, s.years * 12);
  const dtiMax =
    dtiBudget === null
      ? null
      : budgetPrincipal(dtiBudget, s.rate, s.years * 12);
  const ltvMax = Math.floor((collateral * ltv) / 100);
  const collateralLimit = { label: "담보 기준 (LTV)", amount: ltvMax };
  const otherLimits = [];
  if (dtiMax !== null)
    otherLimits.push({ label: "소득 기준 (DTI)", amount: dtiMax });
  if (propertyCap !== null)
    otherLimits.push({
      label: local ? "생애최초 우대 상한" : "주택 시가별 상한",
      amount: propertyCap,
    });
  if (s.price < ltvMax)
    otherLimits.push({ label: "매매대금", amount: s.price });
  const nonDsrLimit = Math.min(ltvMax, ...otherLimits.map((l) => l.amount));
  const limits = [
    collateralLimit,
    { label: "소득 기준 (DSR)", amount: dsrMax },
    ...otherLimits,
  ];
  const amount = Math.min(dsrMax, nonDsrLimit);
  const stressReduction = Math.min(dsrBeforeStress, nonDsrLimit) - amount;
  const loan = { ...initial, amount, rate: s.rate, months: s.years * 12 };
  const monthly = schedule(loan)[0]?.regular ?? 0;
  const assessedMonthly =
    stress === 0
      ? monthly
      : (schedule({ ...loan, rate: assessedRate })[0]?.regular ?? 0);
  return {
    errors,
    result: {
      dsr,
      dti,
      dtiMax,
      dtiBudget,
      dsrDebt,
      dtiDebt: dti === null ? null : dtiDebt,
      ltv,
      ltvMax,
      dsrMax,
      dsrBeforeStress,
      stressReduction,
      pricing,
      propertyCap,
      limits,
      amount,
      monthly,
      stress,
      assessedRate,
      monthlyBudget,
      usedDsr: ((assessedMonthly * 12 + dsrDebt) / s.income) * 100,
      usedDti:
        dti === null ? null : ((monthly * 12 + dtiDebt) / s.income) * 100,
      cash: s.price - amount,
      loan,
    },
  };
}
