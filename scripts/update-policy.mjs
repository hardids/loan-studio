import { appendFile, readFile, writeFile, rename } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import {
  zoneSource,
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
const search =
  "https://www.fsc.go.kr/no010101?srchKey=cn&srchText=" +
  encodeURIComponent("스트레스 DSR");

async function download(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, {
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
      if (length < 2000) throw new Error("공시 본문 없음");
      return new TextDecoder(url === bankSource ? "euc-kr" : "utf-8").decode(
        Buffer.concat(parts),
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

export async function checkPolicy(
  previous,
  { get = download, now = Date.now(), record = false } = {},
) {
  const today = koreaDate(now);
  const next = { ...previous };
  const notes = ["## 공시 대조 결과 · " + today + " (한국 시간)"];
  const errors = [];
  const [zones, stress] = await Promise.allSettled([
    (async () => {
      const parsed = parseZones(await get(zoneSource));
      const { added, removed } = validateZoneChange(previous.zones, parsed);
      next.zones = verified(previous.zones, parsed, now, record);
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
  ]);
  for (const [name, result] of [
    ["규제지역", zones],
    ["스트레스 DSR", stress],
  ]) {
    if (result.status === "fulfilled") notes.push("- " + result.value);
    else {
      const reason = (result.reason?.message || "검증 실패")
        .replace(/[^\p{L}\p{N} .·()\-]/gu, "")
        .slice(0, 150);
      errors.push(name + " · " + reason);
      notes.push(
        "- **" + name + " 갱신 보류** · " + reason + " (기존 값 유지)",
      );
    }
  }
  const changed = !isDeepStrictEqual(previous, next);
  notes.push(
    changed ? "검증한 데이터 또는 확인일 변경 있음" : "데이터 변경 없음",
  );
  return { next, changed, errors, summary: notes.join("\n") + "\n" };
}

async function main() {
  const write = process.argv.includes("--write");
  const previous = JSON.parse(await readFile(file, "utf8"));
  const result = await checkPolicy(previous, {
    record: process.argv.includes("--record"),
  });
  const { next, changed, errors, summary } = result;
  console.log(summary);
  if (write && changed) {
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
      "changed=" + changed + "\nreview=" + Boolean(errors.length) + "\n",
    );
  // Actions reports partial failures after the independently verified section is published.
  if (
    errors.length &&
    !(process.argv.includes("--defer-review") && process.env.GITHUB_OUTPUT)
  )
    process.exitCode = 1;
}
if (import.meta.main) await main();
