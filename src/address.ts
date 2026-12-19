import type { Mortgage } from "./mortgage";
import policy from "./policy.json" with { type: "json" };
import { lastCheck, provinceOf } from "./policyRules.ts";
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
// 행정구역 유효성 확인용. 규제지역 지정 여부는 policy.json에서만 결정합니다.
const wards: Record<string, string[]> = {
  성남시: ["분당구", "수정구", "중원구"],
  수원시: ["영통구", "장안구", "팔달구", "권선구"],
  안양시: ["동안구", "만안구"],
  용인시: ["기흥구", "수지구", "처인구"],
  화성시: ["동탄구", "만세구", "효행구", "병점구"],
  고양시: ["덕양구", "일산동구", "일산서구"],
  부천시: ["소사구", "원미구", "오정구"],
  안산시: ["단원구", "상록구"],
};
const cities = new Set(
  "과천시 광명시 구리시 의왕시 하남시 남양주시 평택시 시흥시 파주시 김포시 의정부시 광주시 양주시 군포시 오산시 이천시 안성시 포천시 양평군 여주시 동두천시 가평군 연천군".split(
    " ",
  ),
);

export function validGyeonggi(district: string, wholeCityAllowed = false) {
  const parts = district.split(" ");
  const [city, ward] = parts;
  if (Object.hasOwn(wards, city))
    return parts.length === 1
      ? wholeCityAllowed
      : parts.length === 2 && wards[city].includes(ward);
  return parts.length === 1 && cities.has(city);
}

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
  if (province === "경기" && !validGyeonggi(district)) return null;
  const key = [province, district].filter(Boolean).join(" ");
  const all = [...list.hot, ...list.regulated];
  // A missing ward in a partially designated area must not default to unregulated.
  if (all.some((item) => item.startsWith(key + " "))) return null;
  const matches = (item: string) => key === item || key.startsWith(item + " ");
  if (list.hot.some(matches)) return "hot";
  if (list.regulated.some(matches)) return "regulated";
  return ["서울", "경기", "인천"].includes(province) ? "metro" : "local";
}
