import { buffer } from "node:stream/consumers";
import { crc32 } from "node:zlib";
import { fromBufferPromise } from "yauzl";
import { ensure } from "./document.mjs";
import { codeSource } from "../src/policyRules.ts";

export const archiveUrl = "https://www.code.go.kr/etc/codeFullDown.do";

// Read only the published text file in memory. Never extract paths from the ZIP.
export async function readArchive(bytes) {
  const zip = await fromBufferPromise(bytes);
  try {
    ensure(zip.entryCount === 1, "법정동코드 압축 파일 구성 변경");
    let text;
    for await (const entry of zip.eachEntry()) {
      ensure(
        entry.fileName === "법정동코드 전체자료.txt" &&
          entry.uncompressedSize <= 8_000_000,
        "법정동코드 파일명 또는 크기 변경",
      );
      const data = await buffer(await zip.openReadStreamPromise(entry));
      ensure(crc32(data) === entry.crc32, "법정동코드 압축 파일 손상");
      text = new TextDecoder("euc-kr", { fatal: true }).decode(data);
    }
    ensure(text, "법정동코드 본문 없음");
    return text;
  } finally {
    zip.close();
  }
}

export function publishedCount(html) {
  const matches = [
    ...html.matchAll(
      /총\s*<strong>\s*<font[^>]*>([\d,]+)<\/font>\s*<\/strong>\s*건/g,
    ),
  ];
  ensure(
    matches.length === 1 && html.includes("법정동코드"),
    "법정동코드 현행 건수 확인 필요",
  );
  return Number(matches[0][1].replaceAll(",", ""));
}

export function parseCodes(text, count, previous) {
  const [header, ...lines] = text.trimEnd().split(/\r?\n/);
  ensure(
    header === "법정동코드\t법정동명\t폐지여부",
    "법정동코드 열 형식 변경",
  );
  const seen = new Set();
  const active = {};
  for (const line of lines) {
    const [code, raw, status, ...rest] = line.split("\t");
    ensure(
      /^\d{10}$/.test(code) &&
        !rest.length &&
        raw?.trim() &&
        ["존재", "폐지"].includes(status),
      "법정동코드 행 형식 또는 폐지 구분 변경",
    );
    ensure(!seen.has(code), "법정동코드 중복");
    seen.add(code);
    if (status === "존재") active[code] = raw.trim().replace(/ +/g, " ");
  }
  ensure(
    count === Object.keys(active).length,
    "행정안전부 현행 건수와 전체자료 불일치",
  );
  ensure(
    Object.keys(previous).every((code) => seen.has(code)),
    "기존 코드의 폐지 기록 누락 또는 과거 자료",
  );
  return active;
}

export function districtCodes(codes) {
  return Object.fromEntries(
    Object.entries(codes).filter(([code]) => code.endsWith("00000")),
  );
}

export function validateCodes(codes, previous) {
  const list = Object.entries(codes);
  const oldSize = Object.keys(previous).length;
  ensure(
    list.length >= 15000 &&
      list.length <= 35000 &&
      Math.abs(list.length - oldSize) <= oldSize * 0.1,
    "법정동코드 대규모 증감 확인 필요",
  );
  const names = new Set();
  const parents = new Set();
  const districts = districtCodes(codes);
  let replaced = 0;
  for (const [code, name] of list) {
    ensure(
      /^\d{10}$/.test(code) &&
        /^[가-힣0-9一-龥() ]{2,100}$/.test(name) &&
        !names.has(name),
      "법정동 명칭 형식 또는 중복 확인 필요",
    );
    names.add(name);
    if (!previous[code]) replaced++;
    const district = code.slice(0, 5) + "00000";
    if (code !== district) {
      ensure(
        districts[district] && name.startsWith(districts[district] + " "),
        "법정동과 상위 시군구 불일치",
      );
      if (!code.endsWith("00")) {
        const town = codes[code.slice(0, 8) + "00"];
        ensure(
          town && name.startsWith(town + " "),
          "법정리와 상위 읍면 불일치",
        );
      }
      parents.add(districts[district]);
    }
  }
  ensure(replaced <= oldSize * 0.25, "법정동코드 대규모 교체 확인 필요");
  const aggregates = new Set(
    Object.values(districts).map((name) =>
      name.split(" ").slice(0, -1).join(" "),
    ),
  );
  for (const [code, name] of Object.entries(districts)) {
    const province = code.slice(0, 2) + "00000000";
    const [sido, city, ward, ...rest] = name.split(" ");
    ensure(/^[가-힣 ]+$/.test(name) && !rest.length, "미지원 시군구 명칭");
    if (code === "3611000000" && name === "세종특별자치시") {
      ensure(parents.has(name), "세종 하위 지역 누락");
      continue;
    }
    ensure(
      districts[province] === sido && (code === province ? !city : !!city),
      "시도 코드와 시군구 명칭 불일치",
    );
    if (ward)
      ensure(
        city.endsWith("시") &&
          ward.endsWith("구") &&
          names.has(sido + " " + city),
        "일반구 소속 시 확인 필요",
      );
    if (city) ensure(/[시군구]$/.test(city), "시군구 단위 변경");
    const hasChild = aggregates.has(name);
    ensure(hasChild !== parents.has(name), "시군구 하위 지역 누락 또는 중복");
  }
  for (const metro of ["서울특별시", "경기도", "인천광역시"])
    ensure(names.has(metro), "수도권 구분 변경 확인 필요");
  return districts;
}

// Code continuity proves a rename. Equal names with different IDs are code changes.
// Do not infer successors for a split or a merger from a similar-looking name.
export function codeChanges(before, after) {
  const addedByName = new Map(
    Object.entries(after)
      .filter(([id]) => !before[id])
      .map(([id, name]) => [name, id]),
  );
  const changes = [];
  for (const [code, name] of Object.entries(before)) {
    if (after[code] === name) continue;
    const next = after[code] ? code : addedByName.get(name);
    if (next && next !== code) addedByName.delete(name);
    changes.push({
      kind: !next ? "폐지" : next === code ? "명칭 변경" : "코드 변경",
      before: [code, name],
      after: next ? [next, after[next]] : null,
    });
  }
  for (const [name, code] of addedByName)
    changes.push({ kind: "신설", before: null, after: [code, name] });
  return changes.sort((a, b) => Number(isDistrict(b)) - Number(isDistrict(a)));
}

export const isDistrict = (row) =>
  [row.before, row.after].some((value) => value?.[0].endsWith("00000"));

export async function readLegalCodes(get, previous) {
  const [html, bytes] = await Promise.all([
    get(codeSource),
    get(archiveUrl, { form: { codeseId: "법정동코드" }, zip: true }),
  ]);
  return parseCodes(await readArchive(bytes), publishedCount(html), previous);
}
