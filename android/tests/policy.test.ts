import test from "node:test";
import assert from "node:assert/strict";
import bundled from "../../src/policy.json" with { type: "json" };
import { validatePolicy, type Policy } from "../web/policy.ts";

function fresh(): Policy {
  const policy = structuredClone(bundled);
  const now = Date.parse(policy.credit.checkedAt) + 1000;
  policy.credit.checkedAt = new Date(now).toISOString();
  return policy;
}

test("the current bundle and independently checked newer sections are compatible", () => {
  assert.deepEqual(validatePolicy(bundled, bundled), bundled);
  const next = fresh();
  assert.deepEqual(validatePolicy(next, bundled), next);
  assert.throws(() => validatePolicy(bundled, next), /Older policy/);
});

test("malformed credit, stressed-rate and disclosure data cannot reach the calculator", () => {
  for (const damage of [
    (p: Policy) => {
      p.credit.laws.pop();
    },
    (p: Policy) => {
      p.credit.bands.pop();
    },
    (p: Policy) => {
      p.credit.bands[0].through = 0;
    },
    (p: Policy) => {
      p.credit.ltv.regulated = 101;
    },
    (p: Policy) => {
      p.stress.local.periodic.pop();
    },
    (p: Policy) => {
      p.stress.local.basic = -0.01;
    },
    (p: Policy) => {
      p.credit.guidance.from = "9999-01-01";
    },
    (p: Policy) => {
      p.zones.checkedAt = "invalid";
    },
  ]) {
    const next = fresh();
    damage(next);
    assert.throws(() => validatePolicy(next, bundled));
  }
});

test("missing geography, unsupported areas and unrecognized document fields are rejected", () => {
  const next = fresh();
  next.zones.hot.push("서울 미확인구");
  assert.throws(() => validatePolicy(next, bundled));
  const partial = fresh();
  delete partial.zones.directory["1100000000"];
  assert.throws(() => validatePolicy(partial, bundled));
  assert.throws(() =>
    validatePolicy({ ...fresh(), address: "never cached" }, bundled),
  );
});

test("a revision retains both snapshots and cannot silently erase previous history", () => {
  const next = fresh();
  const { zones, stress, credit } = next;
  const after = { zones, stress, credit };
  const before = { ...after, credit: bundled.credit };
  next.history.entries.unshift({ at: credit.checkedAt, before, after });
  assert.deepEqual(validatePolicy(next, bundled), next);
  const lost = fresh();
  assert.throws(() => validatePolicy(lost, next), /Inconsistent history/);
  const invalid = structuredClone(next);
  invalid.history.entries[0].before.stress.capital.mixed.length = 0;
  assert.throws(() => validatePolicy(invalid, bundled));
});
