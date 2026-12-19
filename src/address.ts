import type { Mortgage } from "./mortgage";
import policy from "./policy.json" with { type: "json" };
import { lastCheck, provinceOf } from "./policyRules.ts";
import { districtDesignations, districtKeys } from "./districts.ts";
export { zoneSource } from "./policyRules.ts";
export const zones: { checkedAt: string; hot: string[]; regulated: string[] } =
  policy.zones;
export const zoneChecked = lastCheck(zones.checkedAt);
export type PostcodeAddress = {
  address: string;
  sido: string;
  sigungu: string;
  buildingName?: string;
};
export type HousingAddress = {
  label: string;
  district: string;
  resolved: boolean;
};

export function resolveArea(
  data: PostcodeAddress,
  list: Pick<typeof zones, "hot" | "regulated"> = zones,
): Mortgage["area"] | null {
  const province = provinceOf(data.sido?.trim());
  if (!data.address?.trim() || !province) return null;
  const district = (data.sigungu ?? "")
    .trim()
    .replace(/특례시/g, "시")
    .replace(/\s+/g, " ");
  const key = [province, district].filter(Boolean).join(" ");
  const keys = districtKeys(key);
  if (keys.length !== 1) return null;
  const designation = districtDesignations(list).get(keys[0]);
  if (designation) return designation;
  return ["서울", "경기", "인천"].includes(province) ? "metro" : "local";
}
