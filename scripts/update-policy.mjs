import { appendFile, readFile, writeFile, rename } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { readCredit } from "./credit.mjs";
import { readLegalCodes, validateCodes, codeChanges } from "./legal-codes.mjs";
import { compareRules, snapshot } from "../src/policyHistory.ts";
import { guidancePage, supervisors, lawPdf } from "../src/creditSources.ts";
import {
  zoneSource,
  codeSource,
  bankSource,
  fscSource,
  koreaDate,
} from "../src/policyRules.ts";
import {
  parseZones,
  validateZoneChange,
  parseBank,
  parseRelease,
  reconcile,
  releaseIds,
} from "./disclosures.mjs";

const file = fileURLToPath(new URL("../src/policy.json", import.meta.url));
const registryFile = fileURLToPath(
  new URL("../data/legal-codes.json", import.meta.url),
);
const search =
  "https://www.fsc.go.kr/no010101?srchKey=cn&srchText=" +
  encodeURIComponent("스트레스 DSR");

export async function download(url, { form, pdf = false, zip = false } = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, {
        ...(form && { method: "POST", body: new URLSearchParams(form) }),
        ...(zip && { headers: { Referer: codeSource } }),
        signal: AbortSignal.timeout(20000),
        redirect: "error",
      });
      if (!response.ok) throw new Error("HTTP " + response.status);
      const parts = [];
      let length = 0;
      for await (const chunk of response.body) {
        length += chunk.byteLength;
        if (length > 4_000_000) throw new Error("응답 크기 초과");
        parts.push(chunk);
      }
      if (length < (form ? 40 : 2000)) throw new Error("공시 본문 없음");
      const bytes = Buffer.concat(parts);
      if (zip) {
        if (bytes.readUInt32LE(0) !== 0x04034b50)
          throw new Error("ZIP 본문 없음");
        return bytes;
      }
      if (pdf) {
        if (!bytes.subarray(0, 5).equals(Buffer.from("%PDF-")))
          throw new Error("PDF 본문 없음");
        return new Uint8Array(bytes);
      }
      return new TextDecoder(url === bankSource ? "euc-kr" : "utf-8").decode(
        bytes,
      );
    } catch (error) {
      if (attempt >= 3) {
        const detail = error.cause?.code || error.message;
        throw new Error(new URL(url).hostname + " 연결 실패 (" + detail + ")");
      }
      await wait(1500 * attempt);
    }
  }
}

async function findRelease(get, previous, today) {
  for (const id of releaseIds(await get(search), previous)) {
    const table = parseRelease(await get(fscSource(id)), today);
    if (table) return { table, id };
  }
  throw new Error("적용 가능한 금융위 기준표가 없습니다.");
}

function verified(before, data, now, record) {
  const { checkedAt, ...former } = before;
  const age = now - Date.parse(checkedAt);
  if (!Number.isFinite(age) || age < 0)
    throw new Error("저장된 확인일 검토 필요");
  if (!record && age < 7 * 86400_000 && isDeepStrictEqual(former, data))
    return before;
  return { checkedAt: new Date(now).toISOString(), ...data };
}

function creditSummary(data) {
  const { guidance, ltv, dti, dsr, bands, first, laws } = data;
  return [
    "[금융위 행정지도](" +
      guidancePage(guidance.id) +
      ") " +
      guidance.from +
      " ~ " +
      guidance.through,
    laws
      .map(
        (law, i) => "[" + supervisors[i].name + "](" + lawPdf(law.file) + ")",
      )
      .join(" · "),
    "일반 LTV 규제지역 " +
      ltv.regulated +
      "%, 비규제지역 " +
      ltv.ordinary +
      "%",
    "DTI 투기과열 " +
      dti.hot +
      "%, 조정 " +
      dti.regulated +
      "%, 수도권 비규제 " +
      dti.metro +
      "%",
    "DSR 은행 " + dsr.bank + "%, 제2금융권 " + dsr.other + "%",
    "시가별 상한 " +
      bands
        .map(
          (b, i) =>
            (b.through
              ? b.through / 1e8 + "억 이하"
              : bands[i - 1].through / 1e8 + "억 초과") +
            " " +
            b.amount / 1e8 +
            "억",
        )
        .join(" · "),
    "생애최초 LTV 수도권·규제 " +
      ltv.firstMetro +
      "%, 지방 비규제 " +
      ltv.firstLocal +
      "%, DTI " +
      dti.first +
      "%, 우대 상한 " +
      first.cap / 1e8 +
      "억, 수도권·규제 전입 " +
      first.moveInMonths +
      "개월",
  ].join("\n  - ");
}

export async function readDirectory(get, registry) {
  const codes = await readLegalCodes(get, registry.codes);
  const directory = validateCodes(codes, registry.codes);
  return { codes, directory, changes: codeChanges(registry.codes, codes) };
}

export async function checkPolicy(
  previous,
  {
    get = download,
    now = Date.now(),
    record = false,
    creditReader = readCredit,
    directoryReader = readDirectory,
    registry,
  } = {},
) {
  const today = koreaDate(now);
  const next = { ...previous };
  const notes = ["## 공시 대조 결과 · " + today + " (한국 시간)"];
  const errors = [];
  const failedSections = [];
  registry ??= JSON.parse(await readFile(registryFile, "utf8"));
  let nextRegistry = registry;
  const catalogue = directoryReader(get, registry);
  const [legal, zones, stress, credit] = await Promise.allSettled([
    catalogue,
    (async () => {
      const html = await get(zoneSource);
      const data = await catalogue.catch(() => null);
      if (!data) return "행정구역 검증 실패로 국토부 지정 목록도 기존 값 유지";
      const parsed = parseZones(html, data.directory);
      const { added, removed } = validateZoneChange(previous.zones, parsed);
      next.zones = verified(
        previous.zones,
        parsed,
        now,
        record || data.changes.length > 0,
      );
      if (data.changes.length) {
        const entry = { at: next.zones.checkedAt, changes: data.changes };
        nextRegistry = {
          entries: [entry, ...registry.entries],
          codes: data.codes,
        };
      }
      return (
        "[국토부](" +
        zoneSource +
        ") 투기과열지구 " +
        parsed.hot.length +
        "개 항목, 조정대상지역 단독 " +
        parsed.regulated.length +
        "개 항목" +
        (added.length ? "\n  - 추가 " + added.join(", ") : "") +
        (removed.length ? "\n  - 해제 " + removed.join(", ") : "")
      );
    })(),
    (async () => {
      const [html, { table, id }] = await Promise.all([
        get(bankSource),
        findRelease(get, previous.stress.fscId, today),
      ]);
      const bank = parseBank(html, today);
      const data = reconcile(bank, table, id, previous.stress);
      next.stress = verified(previous.stress, data, now, record);
      return (
        "[은행연합회](" +
        bankSource +
        ") " +
        data.published +
        " 공시 · " +
        data.from +
        " ~ " +
        data.through +
        "\n  - [금융위원회](" +
        fscSource(id) +
        ") 지역별 변동형과 혼합형·주기형 12개 값 일치" +
        "\n  - 수도권·규제지역 " +
        bank.capital +
        "%p, 지방 비규제지역 " +
        bank.local +
        "%p" +
        (bank.upcoming ? "\n  - 다음 적용 예정일 " + bank.upcoming : "")
      );
    })(),
    (async () => {
      const data = await creditReader(get, today, previous.credit);
      next.credit = verified(previous.credit, data, now, record);
      return creditSummary(data);
    })(),
  ]);
  let directoryStatus = legal;
  if (legal.status === "fulfilled") {
    const { codes, changes } = legal.value;
    notes.push(
      "- [행정안전부 법정동코드](" +
        codeSource +
        ") 현행 " +
        Object.keys(codes).length +
        "개 · 직전 대비 " +
        changes.length +
        "건",
    );
    if (changes.length && zones.status === "rejected") {
      directoryStatus = {
        status: "rejected",
        reason: new Error(
          "국토부 지정 목록과 대조하지 못해 행정구역 변경 보류",
        ),
      };
    }
  }
  for (const [key, name, result] of [
    ["districts", "행정안전부 법정동코드", directoryStatus],
    ["zones", "규제지역", zones],
    ["stress", "스트레스 DSR", stress],
    ["credit", "주택구입 대출 기준", credit],
  ]) {
    if (result.status === "fulfilled") {
      if (key !== "districts") notes.push("- " + result.value);
    } else {
      failedSections.push(key);
      const reason = (result.reason?.message || "검증 실패")
        .replace(/[^\p{L}\p{N} .·()\-]/gu, "")
        .slice(0, 150);
      errors.push(name + " · " + reason);
      notes.push(
        "- **" + name + " 갱신 보류** · " + reason + " (기존 값 유지)",
      );
    }
  }
  const changes = compareRules(previous, next);
  if (changes.length) {
    const entry = {
      at: new Date(now).toISOString(),
      before: snapshot(previous),
      after: snapshot(next),
    };
    next.history = {
      ...previous.history,
      entries: [entry, ...previous.history.entries],
    };
    notes.push(
      "### 직전 기준과 달라진 항목",
      ...changes.map(
        (row) =>
          "- " +
          row.group +
          " · " +
          row.label +
          " · " +
          row.before +
          " → " +
          row.after +
          " (" +
          row.delta +
          ")",
      ),
    );
  }
  const changed =
    nextRegistry !== registry || !isDeepStrictEqual(previous, next);
  if (nextRegistry !== registry)
    notes.push(
      "행정구역 변경 반영 · " + nextRegistry.entries[0].changes.length + "건",
    );
  else if (!changes.length)
    notes.push(changed ? "확인 시각 또는 출처만 갱신" : "데이터 변경 없음");
  return {
    next,
    nextRegistry,
    changed,
    changes,
    errors,
    failedSections,
    summary: notes.join("\n") + "\n",
  };
}

async function main() {
  const write = process.argv.includes("--write");
  const previous = JSON.parse(await readFile(file, "utf8"));
  const registry = JSON.parse(await readFile(registryFile, "utf8"));
  const result = await checkPolicy(previous, {
    registry,
    record: process.argv.includes("--record"),
  });
  const { next, changed, errors, summary } = result;
  console.log(summary);
  if (write && changed) {
    if (result.nextRegistry !== registry) {
      await writeFile(
        registryFile + ".tmp",
        JSON.stringify(result.nextRegistry, null, 2) + "\n",
        "utf8",
      );
      await rename(registryFile + ".tmp", registryFile);
    }
    await writeFile(
      file + ".tmp",
      JSON.stringify(next, null, 2) + "\n",
      "utf8",
    );
    await rename(file + ".tmp", file);
  }
  if (process.env.GITHUB_STEP_SUMMARY)
    await appendFile(process.env.GITHUB_STEP_SUMMARY, summary);
  if (process.env.GITHUB_OUTPUT)
    await appendFile(
      process.env.GITHUB_OUTPUT,
      "changed=" +
        changed +
        "\ndistricts_changed=" +
        (result.nextRegistry !== registry) +
        "\nreview=" +
        Boolean(errors.length) +
        "\nsections=" +
        result.failedSections.join(",") +
        "\n",
    );
  // Actions reports partial failures after the independently verified section is published.
  if (
    errors.length &&
    !(process.argv.includes("--defer-review") && process.env.GITHUB_OUTPUT)
  )
    process.exitCode = 1;
}
if (import.meta.main) await main();
