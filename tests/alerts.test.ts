import test from "node:test";
import assert from "node:assert/strict";
import {
  githubClient,
  openAlert,
  syncAlert,
  failureReasons,
} from "../scripts/policy-issues.mjs";
const env = {
  GITHUB_REPOSITORY: "owner/example",
  GITHUB_RUN_ID: "100",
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
    if (method === "GET")
      return Response.json(issues.filter((i) => i.state === "open"));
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
