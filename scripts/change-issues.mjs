import { appendFile, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  compareRules,
  historyHash,
  revisionSources,
  snapshot,
  stamp,
} from "../src/policyHistory.ts";
import {
  botIssues,
  createAssigned,
  githubClient,
  isBotIssue,
  openAlert,
  runUrl,
} from "./policy-issues.mjs";

const loadJSON = async (path) =>
  JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));

// The confirmation time belongs to the persisted revision, not to this run.
// Closed issues also count as delivered. Test markers never satisfy a real revision.
export async function missingChanges(api, entries) {
  if (!entries.length) return [];
  const sent = new Set(
    (await botIssues(api, "all")).map((issue) =>
      issue.body?.split("\n", 1)[0].trim(),
    ),
  );
  const missing = [];
  for (const entry of entries.toReversed()) {
    const marker = "<!-- loan-studio-policy-change-v1 " + entry.at + " -->";
    if (sent.has(marker)) continue;
    const rows = compareRules(entry.before, entry.after);
    if (rows.length) {
      missing.push({ marker, entry, rows });
      sent.add(marker);
    }
  }
  return missing;
}

function cell(value) {
  return value
    .replace(/[\r\n]+/g, " ")
    .replaceAll("@", "＠")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replace(/[\\|*_\x60[\]]/g, "\\$&");
}

function notice(env, { marker, entry, rows }, test) {
  const groups = [
    ...new Set(rows.map((row) => row.group.split(" · ")[0])),
  ].join(", ");
  const title = test
    ? "[테스트] 규제 변경 알림 · 가상 수치"
    : "[규제 변경] " +
      groups +
      " · " +
      rows.length +
      "건 (" +
      stamp(entry.at) +
      " 확인)";
  const details = test
    ? "**알림 확인용 가상 예시입니다. 아래 수치는 실제 규제나 계산기에 반영되지 않습니다. 확인 후 자동으로 닫힙니다.**"
    : "**" +
      stamp(entry.at) +
      " (한국 시간) 확인** · 직전 기준과 달라진 항목 " +
      rows.length +
      "건입니다. 확인 시각과 시행일은 다를 수 있습니다.";
  const links = test
    ? []
    : revisionSources(entry.after, rows).map(
        ({ name, url }) => "[" + name + "](" + url + ")",
      );
  const calculator =
    "[" +
    (test
      ? "계산기의 실제 규제 변경 이력"
      : "계산기에서 이 변경과 내 예상 한도 차이 보기") +
    "](" +
    env.PAGE_URL +
    historyHash(test ? undefined : entry.at) +
    ")";
  const body = [
    marker,
    details,
    "",
    "| 구분 | 항목 | 변경 전 | 변경 후 | 증감 |",
    "| --- | --- | ---: | ---: | ---: |",
    ...rows.map(
      ({ group, label, before, after, delta }) =>
        "| " +
        [group, label, before, after, delta].map(cell).join(" | ") +
        " |",
    ),
    "",
    calculator + " · [자동 갱신 실행 기록](" + runUrl(env) + ")",
    ...(links.length ? ["", "#### 관련 공시", links.join(" · ")] : []),
  ].join("\n");
  return { title, body };
}

export async function syncChanges(api, env, entries) {
  if (env.DEPLOY !== "success") return [];
  const numbers = [];
  for (const change of await missingChanges(api, entries)) {
    const created = await createAssigned(
      api,
      env,
      notice(env, change, false),
      "주택대출 규제 변경 내역을 확인해 주세요.",
    );
    numbers.push(created.number);
  }
  return numbers;
}

// Only the opt-in dispatch may create this public test issue. Do not write the fixture to policy.json.
export async function testNotification(api, env) {
  if (
    env.GITHUB_EVENT_NAME !== "workflow_dispatch" ||
    env.TEST_NOTIFICATION !== "true" ||
    env.DEPLOY !== "success"
  )
    throw new Error("배포에 성공한 수동 테스트에서만 실행할 수 있습니다.");
  const before = snapshot(await loadJSON("../tests/fixtures/2026h2.json"));
  const after = snapshot(before);
  after.credit.ltv.regulated = 45;
  after.credit.bands[1].amount = 300000000;
  after.credit.first.moveInMonths = 8;
  after.stress.capital.periodic[0] = 50;
  const marker =
    "<!-- loan-studio-policy-test-v1 " + env.GITHUB_RUN_ID + " -->";
  const expected = notice(
    env,
    { marker, rows: compareRules(before, after) },
    true,
  );
  const previous = (await botIssues(api, "all")).find((i) =>
    i.body?.startsWith(marker),
  );
  const issue =
    previous ??
    (await createAssigned(
      api,
      env,
      expected,
      "가상 수치를 사용한 규제 변경 알림 테스트입니다.",
    ));
  const path = "/" + issue.number;
  const saved = await api("GET", path);
  if (
    !isBotIssue(saved) ||
    saved.title !== expected.title ||
    saved.body?.replaceAll("\r\n", "\n") !== expected.body
  )
    throw new Error(
      "테스트 이슈 #" + issue.number + "의 작성자와 내용을 확인하세요.",
    );
  if (saved.state !== "closed") {
    const closed = await api("PATCH", path, {
      state: "closed",
      state_reason: "completed",
    });
    if (closed.state !== "closed") throw new Error("테스트 이슈 종료 실패");
  }
  return issue.number;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const env = process.env;
  const api = githubClient(env);
  const { history } = await loadJSON("../src/policy.json");
  if (process.argv.includes("--pending")) {
    const pending =
      Boolean(await openAlert(api)) ||
      (await missingChanges(api, history.entries)).length > 0;
    await appendFile(env.GITHUB_OUTPUT, "pending=" + pending + "\n");
  } else {
    const link = (n) =>
      "[#" +
      n +
      "](https://github.com/" +
      env.GITHUB_REPOSITORY +
      "/issues/" +
      n +
      ")";
    const numbers = await syncChanges(api, env, history.entries);
    const messages = [
      numbers.length
        ? "규제 변경 이슈 생성 · " + numbers.map(link).join(", ")
        : "새로 알릴 실제 규제 변경 없음",
    ];
    if (env.TEST_NOTIFICATION === "true") {
      const number = await testNotification(api, env);
      messages.push(
        "가상 규제 변경 테스트 이슈 등록·내용 검증·종료 확인 · " + link(number),
      );
    }
    console.log(messages.join("\n"));
    if (env.GITHUB_STEP_SUMMARY)
      await appendFile(env.GITHUB_STEP_SUMMARY, messages.join("\n\n") + "\n");
  }
}
