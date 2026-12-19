import test from "node:test";
import assert from "node:assert/strict";
import reference from "./fixtures/2026h2.json" with { type: "json" };
import { snapshot, type Revision } from "../src/policyHistory.ts";
import {
  missingChanges,
  syncChanges,
  testNotification,
} from "../scripts/change-issues.mjs";
import {
  githubClient,
  openAlert,
  syncAlert,
  failureReasons,
} from "../scripts/policy-issues.mjs";
const env = {
  GITHUB_REPOSITORY: "owner/example",
  GITHUB_RUN_ID: "100",
  PAGE_URL: "https://owner.github.io/example/",
  GH_TOKEN: "test-token",
  BUILD: "success",
  SAVE: "success",
  DEPLOY: "success",
  REVIEW: "skipped",
  FAILED_SECTIONS: "",
};

function mockGitHub(ignoreOwner = false) {
  const requests: {
    method: string;
    path: string;
    data?: Record<string, unknown>;
  }[] = [];
  const issues: any[] = [];
  const api = githubClient(env, async (url: string, options: RequestInit) => {
    const path = url.split("/issues")[1];
    assert.ok(
      url.startsWith("https://api.github.com/repos/owner/example/issues"),
    );
    assert.equal(
      (options.headers as Record<string, string>).Authorization,
      "Bearer test-token",
    );
    const data = options.body ? JSON.parse(String(options.body)) : undefined;
    const method = options.method!;
    requests.push({ method, path, data });
    if (method === "GET") {
      if (path.startsWith("/"))
        return Response.json(issues.find((i) => path === "/" + i.number));
      const query = new URLSearchParams(path);
      const offset = (Number(query.get("page")) - 1) * 100;
      const list =
        query.get("state") === "all"
          ? issues
          : issues.filter((i) => i.state === "open");
      return Response.json(list.slice(offset, offset + 100));
    }
    if (method === "POST" && path === "") {
      const item = {
        ...data,
        number: issues.length + 1,
        state: "open",
        user: { login: "github-actions[bot]" },
        assignees: ignoreOwner
          ? []
          : data.assignees.map((login: string) => ({ login })),
      };
      issues.push(item);
      return Response.json(item);
    }
    if (method === "PATCH") {
      const existing = issues.find((i) => path === "/" + i.number);
      return Response.json(Object.assign(existing, data));
    }
    assert.equal(path, "/1/comments");
    return Response.json({ id: 1 });
  });
  return { api, issues, requests };
}
test("first failure assigns the owner, repeated failures update one issue and recovery closes it", async () => {
  const { api, issues, requests } = mockGitHub();
  await syncAlert(api, env);
  assert.equal(issues.length, 0);
  const failure = {
    ...env,
    REVIEW: "failure",
    FAILED_SECTIONS: "stress,credit,private-address",
  };
  await syncAlert(api, failure);
  assert.equal(issues.length, 1);
  assert.deepEqual(requests.find((r) => r.method === "POST")?.data?.assignees, [
    "owner",
  ]);
  assert.match(issues[0].body, /스트레스 DSR 공시 검증/);
  assert.match(issues[0].body, /비율·한도·우대 조건/);
  assert.doesNotMatch(issues[0].body, /test-token|private-address/);
  assert.equal((await openAlert(api)).number, 1);
  await syncAlert(api, {
    ...env,
    BUILD: "failure",
    GITHUB_RUN_ID: "101",
    DEPLOY: "skipped",
  });
  assert.match(issues[0].body, /테스트·빌드/);
  assert.match(issues[0].body, /runs\/100/);
  assert.match(issues[0].body, /runs\/101/);
  assert.equal(issues.length, 1);
  await syncAlert(api, { ...env, DEPLOY: "skipped" });
  assert.equal(issues[0].state, "open");
  await syncAlert(api, { ...env, GITHUB_RUN_ID: "102" });
  assert.equal(issues[0].state, "closed");
  assert.equal(issues[0].state_reason, "completed");
  assert.match(issues[0].body, /runs\/102/);
  await syncAlert(api, {
    ...env,
    SAVE: "failure",
    DEPLOY: "skipped",
    GITHUB_RUN_ID: "103",
  });
  assert.equal(issues.length, 2);
  assert.match(issues[1].body, /기준 저장/);
});
test("fallback mention and deployment failure, unrelated issues and PRs are left alone", async () => {
  const { api, issues, requests } = mockGitHub(true);
  await syncAlert(api, { ...env, DEPLOY: "failure" });
  assert.match(issues[0].body, /Pages 배포/);
  assert.match(
    String(requests.find((r) => r.path === "/1/comments")?.data?.body),
    /@owner/,
  );
  const issue = issues[0];
  issues.push(
    { ...issue, number: 2, user: { login: "someone-else" } },
    { ...issue, number: 3, pull_request: {} },
  );
  issue.state = "closed";
  assert.equal(await openAlert(api), undefined);
  await syncAlert(api, env);
  assert.deepEqual(
    issues.map((x) => x.state),
    ["closed", "open", "open"],
  );
  assert.equal(failureReasons({ ...env, REVIEW: "failure" }).length, 1);
});
test("a failed API response never counts as an empty list of alerts", async () => {
  const api = githubClient(
    env,
    async () => new Response("private", { status: 403 }),
  );
  await assert.rejects(syncAlert(api, env), /HTTP 403/);
});

function revision(): Revision {
  return {
    at: "2026-12-20T15:10:00.000Z",
    before: snapshot(reference),
    after: snapshot(reference),
  };
}
test("a published change shares the calculator's table, source links and Korean confirmation time", async () => {
  const { api, issues } = mockGitHub();
  const entry = revision();
  const { credit, stress, zones } = entry.after;
  credit.ltv.regulated = 35;
  credit.dti.hot = 45;
  credit.dsr.bank = 42;
  credit.bands[1].amount = 3e8;
  credit.first.review = false;
  credit.first.moveInMonths = 8;
  stress.capital.periodic[0] = 50;
  zones.hot.push("가상시");
  assert.deepEqual(await syncChanges(api, env, [entry]), [1]);
  const { body, title, assignees } = issues[0];
  assert.deepEqual(assignees, [{ login: "owner" }]);
  assert.match(body, /^@owner /m);
  assert.match(title, /규제 변경.*9건.*2026.12.21 00:10/);
  for (const text of [
    "| 구분 | 항목 | 변경 전 | 변경 후 | 증감 |",
    "LTV | 일반 · 규제지역 | 40% | 35% | −5%p",
    "DTI | 투기과열지구 | 40% | 45% | +5%p",
    "DSR | 은행권 | 40% | 42% | +2%p",
    "15억 원 초과 ~ 25억 원 이하 | 4억 원 | 3억 원 | −1억 원",
    "생애최초 | 불가피한 사유에 대한 예외 심사 | 명시 | 미기재 | 문구 삭제",
    "전입 기한 | 6개월 | 8개월 | +2개월",
    "주기형 · 30% 미만 가산금리 | 1.2%p | 1.5%p | +0.3%p",
    "가상시 | 비규제지역 | 투기과열지구 | 신규 지정",
    env.PAGE_URL + "#policy-history-" + entry.at,
    "runs/100",
    "rt.molit.go.kr",
    "fsc.go.kr/no010101/88341",
    "portal.kfb.or.kr",
    "postNo=4918",
    "flSeq=172714937",
  ])
    assert.ok(body.includes(text), text);
  assert.doesNotMatch(body, /test-token/);
});

test("no announcement for metadata or a failed deploy, later catch up once including closed and paginated notices", async () => {
  const { api, issues } = mockGitHub();
  const entry = revision();
  entry.after.credit.guidance.id++;
  entry.after.zones.checkedAt = entry.at;
  assert.deepEqual(await syncChanges(api, env, [entry]), []);
  entry.after.credit.dsr.other = 45;
  assert.deepEqual(
    await syncChanges(api, { ...env, DEPLOY: "failure" }, [entry]),
    [],
  );
  assert.equal((await missingChanges(api, [entry])).length, 1);
  await syncChanges(api, env, [entry]);
  const [sent] = issues;
  sent.state = "closed";
  issues.unshift(
    ...Array.from({ length: 100 }, () => ({
      ...sent,
      user: { login: "other" },
    })),
  );
  assert.deepEqual(await missingChanges(api, [entry]), []);
  assert.deepEqual(
    await syncChanges(api, { ...env, GITHUB_RUN_ID: "101" }, [entry]),
    [],
  );
  const next = { ...entry, at: "2026-12-22T00:00:00Z" };
  assert.deepEqual(await syncChanges(api, env, [next, entry]), [102]);
  assert.equal(sent.state, "closed");
});

test("independent recovery only closes failure issues and ignores non-bot issues and PRs", async () => {
  const { api, issues } = mockGitHub();
  const entry = revision();
  entry.after.credit.ltv.ordinary = 60;
  const partial = { ...env, FAILED_SECTIONS: "stress", REVIEW: "failure" };
  await syncAlert(api, partial);
  await syncChanges(api, partial, [entry]);
  await syncAlert(api, env);
  assert.deepEqual(
    issues.map((i) => i.state),
    ["closed", "open"],
  );
  assert.doesNotMatch(issues[1].body, /스트레스 DSR|국토부/);
  issues.push({ ...issues[1], number: 3, pull_request: {} });
  issues[1].user = { login: "other" };
  assert.equal((await missingChanges(api, [entry])).length, 1);
});

test("manual smoke test posts a marked example, verifies it and closes only the test issue once per run", async () => {
  const { api, issues, requests } = mockGitHub();
  const manual = {
    ...env,
    GITHUB_EVENT_NAME: "workflow_dispatch",
    TEST_NOTIFICATION: "true",
  };
  await assert.rejects(testNotification(api, env));
  await assert.rejects(
    testNotification(api, { ...manual, GITHUB_EVENT_NAME: "schedule" }),
  );
  await assert.rejects(testNotification(api, { ...manual, DEPLOY: "failure" }));
  const entry = revision();
  entry.after.credit.ltv.regulated = 45;
  await syncChanges(api, env, [entry]);
  assert.equal(await testNotification(api, manual), 2);
  assert.equal(await testNotification(api, manual), 2);
  assert.deepEqual(
    issues.map((i) => i.state),
    ["open", "closed"],
  );
  assert.match(issues[1].title, /^\[테스트\]/);
  assert.match(issues[1].body, /가상 예시/);
  assert.match(issues[1].body, /^@owner /m);
  assert.match(issues[1].body, /40% \| 45% \| \+5%p/);
  assert.doesNotMatch(issues[1].body, /관련 공시|test-token/);
  assert.equal(requests.filter((r) => r.method === "PATCH").length, 1);
  issues[1].body += "edited";
  await assert.rejects(testNotification(api, manual), /테스트 이슈/);
});

test("only the repository owner is mentioned, even when assignment is unavailable", async () => {
  const { api, issues, requests } = mockGitHub(true);
  const change = revision();
  change.after.zones.hot.push("가상시 | @unexpected");
  await syncChanges(api, env, [change]);
  assert.deepEqual(issues[0].body.match(/@[\w-]+/g), ["@owner"]);
  assert.equal(
    requests.filter((request) => request.method === "POST").length,
    1,
  );
});
