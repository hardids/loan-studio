import { appendFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const marker = "<!-- loan-studio-policy-alert-v1 -->";
const title = "[자동 갱신] 주택대출 기준 업데이트 실패";
const sections = {
  districts: "행정안전부 법정동코드",
  zones: "규제지역",
  stress: "스트레스 DSR",
  credit: "주택구입 비율·한도·우대 조건",
};

export function githubClient({ GITHUB_REPOSITORY, GH_TOKEN }, send = fetch) {
  if (!GH_TOKEN || !/^[\w.-]+\/[\w.-]+$/.test(GITHUB_REPOSITORY))
    throw new Error("GitHub 설정 확인 필요");
  return async (method, path, data) => {
    const response = await send(
      "https://api.github.com/repos/" + GITHUB_REPOSITORY + "/issues" + path,
      {
        method,
        redirect: "error",
        signal: AbortSignal.timeout(20000),
        headers: {
          Authorization: "Bearer " + GH_TOKEN,
          Accept: "application/vnd.github+json",
          "Content-Type": "application/json",
        },
        body: data ? JSON.stringify(data) : undefined,
      },
    );
    if (!response.ok)
      throw new Error(
        "GitHub Issues " + method + " 실패 (HTTP " + response.status + ")",
      );
    return response.json();
  };
}

export async function botIssues(api, state) {
  const issues = [];
  for (let page = 1; ; page++) {
    const list = await api(
      "GET",
      "?state=" +
        state +
        "&creator=github-actions%5Bbot%5D&per_page=100&page=" +
        page,
    );
    issues.push(...list.filter(isBotIssue));
    if (list.length < 100) return issues;
  }
}

export function isBotIssue(item) {
  return !item.pull_request && item.user?.login === "github-actions[bot]";
}

export async function openAlert(api) {
  return (await botIssues(api, "open")).find((item) =>
    item.body?.startsWith(marker),
  );
}

export function runUrl(env) {
  return (
    "https://github.com/" +
    env.GITHUB_REPOSITORY +
    "/actions/runs/" +
    env.GITHUB_RUN_ID
  );
}

export async function createAssigned(api, env, issue, fallbackNote) {
  const owner = env.GITHUB_REPOSITORY.split("/")[0];
  const created = await api("POST", "", { ...issue, assignees: [owner] });
  // Change notices mention the owner in the body. Only failure alerts need a fallback.
  if (
    fallbackNote &&
    !created.assignees?.some(
      (user) => user.login.toLowerCase() === owner.toLowerCase(),
    )
  )
    await api("POST", "/" + created.number + "/comments", {
      body:
        "@" + owner + " " + fallbackNote + " [실행 기록](" + runUrl(env) + ")",
    });
  return created;
}

export function failureReasons(env) {
  const failed = new Set((env.FAILED_SECTIONS ?? "").split(","));
  const reasons = Object.entries(sections)
    .filter(([key]) => failed.has(key))
    .map(([, name]) => name + " 공시 검증");
  if (env.REVIEW === "failure" && !reasons.length) reasons.push("공시 검증");
  if (env.BUILD !== "success") reasons.push("자료 수집·테스트·빌드");
  if (env.SAVE === "failure" || env.SAVE === "cancelled")
    reasons.push("기준 저장");
  if (env.DEPLOY === "failure" || env.DEPLOY === "cancelled")
    reasons.push("GitHub Pages 배포");
  if (env.DISTRICTS_CHANGED === "true" && env.DEPLOY !== "success")
    reasons.push("법정동코드 변경 배포 미완료");
  return reasons;
}

export async function syncAlert(api, env) {
  const current = await openAlert(api);
  const reasons = failureReasons(env);
  const url = runUrl(env);
  if (!reasons.length) {
    if (!current || env.DEPLOY !== "success") return "처리할 이슈 없음";
    await api("PATCH", "/" + current.number, {
      state: "closed",
      state_reason: "completed",
      body:
        current.body + "\n\n[공시 재검증과 배포에 성공했습니다.](" + url + ")",
    });
    return "복구 확인 · #" + current.number + " 종료";
  }
  // Only controlled labels and run links go into this public repository.
  const first =
    current?.body.match(
      /\[최초 실패\]\(https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/actions\/runs\/\d+\)/,
    )?.[0] ?? "[최초 실패](" + url + ")";
  const failedDirectory = reasons.some((reason) =>
    reason.includes("법정동코드"),
  );
  const subject = failedDirectory
    ? "[자동 갱신] 행정안전부 법정동코드 업데이트 실패"
    : title;
  const body = [
    marker,
    (failedDirectory ? "@" + env.GITHUB_REPOSITORY.split("/")[0] + " " : "") +
      "대출 계산기 자동 갱신 중 확인이 필요한 항목입니다.",
    "",
    ...reasons.map((reason) => "- " + reason),
    "",
    first + " · [최근 실행 요약과 로그](" + url + ")",
    "",
    "검증에 실패한 공시는 이전 값을 유지합니다. 배포가 실패했다면 실제 사이트와 저장소의 기준이 다를 수 있습니다.",
    "다음 공시 확인과 배포가 모두 성공하면 이 이슈는 자동으로 닫힙니다.",
  ].join("\n");
  if (current) {
    const newDirectoryFailure =
      failedDirectory && !current.body.includes("법정동코드");
    if (current.body !== body || current.title !== subject)
      await api("PATCH", "/" + current.number, { title: subject, body });
    if (newDirectoryFailure)
      await api("POST", "/" + current.number + "/comments", {
        body:
          "@" +
          env.GITHUB_REPOSITORY.split("/")[0] +
          " 법정동코드 갱신도 보류됐습니다. [실행 기록](" +
          url +
          ")",
      });
    return "기존 이슈 갱신 · #" + current.number;
  }
  const created = await createAssigned(
    api,
    env,
    { title: subject, body },
    failedDirectory ? undefined : "자동 갱신 오류를 확인해 주세요.",
  );
  return "오류 이슈 생성 · #" + created.number;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const env = process.env;
  const message = await syncAlert(githubClient(env), env);
  console.log(message);
  if (env.GITHUB_STEP_SUMMARY)
    await appendFile(env.GITHUB_STEP_SUMMARY, message + "\n");
}
