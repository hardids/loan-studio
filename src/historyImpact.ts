import { resolveArea } from "./address.ts";
import { mortgage, type Mortgage } from "./mortgage.ts";
import { numericChange, type Rules, type Revision } from "./policyHistory.ts";

export function limitWithRules(input: Mortgage, rules: Rules) {
  let area: Mortgage["area"] | null = input.area;
  if (input.address) {
    if (!input.address.resolved) return null;
    const [sido, ...parts] = input.address.district.trim().split(/\s+/);
    area = resolveArea(
      { sido, sigungu: parts.join(" "), address: input.address.label },
      rules.zones,
    );
    if (!area) return null;
  }
  return (
    mortgage({ ...input, area }, rules.stress, rules.credit).result?.amount ??
    null
  );
}

export function limitChange(input: Mortgage, revision: Revision) {
  const a = limitWithRules(input, revision.before);
  const b = limitWithRules(input, revision.after);
  return a === null || b === null
    ? null
    : numericChange("내 조건", "예상 한도", a, b, "원");
}
