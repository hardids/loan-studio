import type { Mortgage } from "./mortgage";
import policy from "./policy.json" with { type: "json" };
import { lastCheck } from "./policyRules.ts";
import {
  districtDesignations,
  districtKeys,
  districtProvince,
  type Designations,
} from "./districts.ts";
export { zoneSource } from "./policyRules.ts";
export const zones: Designations & { checkedAt: string } = policy.zones;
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
  list: Designations = zones,
): Mortgage["area"] | null {
  const province = districtProvince(data.sido?.trim(), list.directory);
  if (!data.address?.trim() || !province) return null;
  const district = (data.sigungu ?? "")
    .trim()
    .replace(/특례시/g, "시")
    .replace(/\s+/g, " ");
  const key = [province, district].filter(Boolean).join(" ");
  const keys = districtKeys(key, list.directory);
  if (keys.length !== 1) return null;
  const designation = districtDesignations(list).get(keys[0]);
  if (designation) return designation;
  return ["서울", "경기", "인천"].includes(province) ? "metro" : "local";
}
