import policy from "./policy.json" with { type: "json" };
import type { Mortgage } from "./mortgage";
import { koreaDate, stale } from "./policyRules.ts";

export const credit = policy.credit;
export type CreditRules = typeof credit;

export function needsCreditCheck(now = Date.now(), rules = credit) {
  const today = koreaDate(now);
  return (
    stale(rules.checkedAt, now) ||
    today < rules.guidance.from ||
    today > rules.guidance.through
  );
}

export function dtiLimit(s: Mortgage, rules = credit) {
  if (s.area === "local" || (!s.apartment && s.area !== "hot")) return null;
  return s.first ? rules.dti.first : rules.dti[s.area];
}

export function purchaseLimits(s: Mortgage, rules = credit) {
  const local = s.area === "local";
  const regulated = s.area === "hot" || s.area === "regulated";
  const ltv = s.first
    ? local
      ? rules.ltv.firstLocal
      : rules.ltv.firstMetro
    : regulated
      ? rules.ltv.regulated
      : rules.ltv.ordinary;
  const collateral = s.appraisal ?? s.price;
  const priceCap = local
    ? null
    : rules.bands.find(
        (band) => band.through === null || collateral <= band.through,
      )!.amount;
  const firstCap = s.first ? rules.first.cap : null;
  const useFirstCap =
    firstCap !== null && (priceCap === null || firstCap < priceCap);
  return {
    ltv,
    dsr: rules.dsr[s.sector],
    propertyCap: useFirstCap ? firstCap : priceCap,
    capLabel: useFirstCap ? "생애최초 우대 상한" : "주택 시가별 상한",
  };
}
