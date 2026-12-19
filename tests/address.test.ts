import test from "node:test";
import assert from "node:assert/strict";
import { resolveArea } from "../src/address.ts";
import { districtKeys } from "../src/districts.ts";
import { provinceOf } from "../src/policyRules.ts";
import { regions, mortgage } from "./fixture.ts";
import { homeExample } from "../src/mortgage.ts";
test("MOLIT designation boundaries, including July 2026 additions", () => {
  const region = (sido: string, sigungu: string) =>
    resolveArea({ sido, sigungu, address: sido + " " + sigungu }, regions);
  for (const d of [
    "구리시",
    "과천시",
    "광명시",
    "의왕시",
    "하남시",
    "성남시 수정구",
    "성남시 중원구",
    "성남시 분당구",
    "수원시 영통구",
    "수원시 장안구",
    "수원시 팔달구",
    "안양시 동안구",
    "용인시 수지구",
    "용인시 기흥구",
    "화성시 동탄구",
  ])
    assert.equal(region("경기", d), "hot", d);
  for (const d of [
    "수원시 권선구",
    "안양시 만안구",
    "용인시 처인구",
    "화성시 병점구",
    "화성시 효행구",
    "화성시 만세구",
    "남양주시",
    "고양시 덕양구",
  ])
    assert.equal(region("경기도", d), "metro", d);
  assert.equal(region("서울특별시", "도봉구"), "hot");
  assert.equal(region("인천", "남동구"), "metro");
  assert.equal(region("부산", "해운대구"), "local");
  assert.equal(region("경기", "화성시"), null);
  assert.equal(region("경기", "수원시 미확인구"), null);
  assert.equal(region("미상", "기흥구"), null);
  assert.equal(region("서울", "가상구"), null);
  assert.equal(region("서울", ""), null);
  assert.equal(region("부산", "강남구"), null);
  assert.equal(region("인천", "검단구"), "metro");
  assert.equal(region("충북", "청주시"), null);
  assert.equal(region("충청북도", "청주시 상당구"), "local");
  assert.equal(region("전남광주통합특별시", "광산구"), "local");
  assert.equal(region("세종특별자치시", ""), "local");
  assert.equal(region("세종", "가상구"), null);
});
test("each province expands to the distinct address units in the 2026-12-19 MOIS directory", () => {
  // Exclude parent cities when listed wards are also present. Sejong has no ward.
  const counts = {
    서울특별시: 25,
    전남광주통합특별시: 27,
    부산광역시: 16,
    대구광역시: 9,
    인천광역시: 11,
    대전광역시: 5,
    울산광역시: 5,
    경기도: 47,
    충청북도: 14,
    충청남도: 16,
    경상북도: 23,
    경상남도: 22,
    제주특별자치도: 2,
    강원특별자치도: 18,
    전북특별자치도: 15,
    세종특별자치시: 1,
  };
  for (const [sido, count] of Object.entries(counts)) {
    const province = provinceOf(sido)!;
    const directory = regions.directory;
    const keys = districtKeys(province, directory);
    assert.equal(keys.length, count, sido);
    assert.equal(new Set(keys).size, count, sido);
    for (const key of keys) {
      const sigungu = key.slice(province.length).trim();
      const address = { address: key, sido, sigungu };
      assert.equal(
        resolveArea(address, { hot: [province], regulated: [key], directory }),
        "hot",
        key,
      );
      assert.equal(
        resolveArea(address, { hot: [], regulated: [key], directory }),
        "regulated",
        key,
      );
    }
  }
  assert.deepEqual(
    districtKeys("광주 광산구", regions.directory),
    districtKeys("전남광주 광산구", regions.directory),
  );
  assert.deepEqual(
    districtKeys("전남 여수시", regions.directory),
    districtKeys("전남광주 여수시", regions.directory),
  );
});
test("default area, unresolved address and first purchase price ceiling", () => {
  assert.equal(homeExample.area, "hot");
  assert.equal(
    mortgage({
      ...homeExample,
      address: { label: "불완전한 주소", district: "경기", resolved: false },
    }).result,
    null,
  );
  const r = mortgage({
    ...homeExample,
    first: true,
    price: 20e8,
    income: 3e8,
  }).result!;
  assert.equal(r.ltv, 70);
  assert.equal(r.amount, 4e8);
});
