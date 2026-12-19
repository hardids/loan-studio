import test from "node:test";
import assert from "node:assert/strict";
import { homeExample } from "../src/mortgage.ts";
import { mortgage } from "./fixture.ts";
const rich = { ...homeExample, income: 700000000 };
test("area and first purchase change LTV without changing the DSR threshold", () => {
  for (const [area, ordinary, first] of [
    ["hot", 40, 70],
    ["regulated", 40, 70],
    ["metro", 70, 70],
    ["local", 70, 80],
  ] as const) {
    assert.equal(mortgage({ ...rich, area }).result?.ltv, ordinary);
    assert.equal(mortgage({ ...rich, area, first: true }).result?.ltv, first);
  }
  const a = mortgage({ ...rich, area: "hot" }).result!,
    b = mortgage({ ...rich, area: "hot", first: true }).result!;
  assert.equal(b.amount - a.amount, 240000000);
  assert.equal(a.cash - b.cash, 240000000);
});
test("appraised market value drives price bands at both inclusive boundaries", () => {
  for (const [price, cap] of [
    [15e8, 6e8],
    [15e8 + 1, 4e8],
    [25e8, 4e8],
    [25e8 + 1, 2e8],
  ]) {
    assert.equal(mortgage({ ...rich, price }).result?.propertyCap, cap);
  }
  assert.equal(
    mortgage({ ...rich, price: 15e8, appraisal: 16e8 }).result?.amount,
    4e8,
  );
  assert.equal(mortgage({ ...rich, area: "local" }).result?.propertyCap, null);
  assert.equal(
    mortgage({ ...rich, area: "local", first: true }).result?.propertyCap,
    6e8,
  );
});
test("existing debt and underwriting stress reduce DSR capacity, actual loan uses contract rate", () => {
  const dsrLimited = { ...homeExample, area: "metro" as const };
  const fixed = mortgage(dsrLimited).result!;
  const variable = mortgage({
    ...dsrLimited,
    rateType: "variable",
  }).result!;
  assert.equal(mortgage({ ...homeExample, sector: "other" }).result?.dsr, 50);
  assert.ok(variable.amount < fixed.amount);
  assert.equal(variable.assessedRate, 7);
  assert.equal(variable.loan.rate, 4);
  assert.ok(variable.usedDsr <= 40);
  assert.equal(
    mortgage({ ...homeExample, mortgageDebt: homeExample.income * 0.4 }).result
      ?.amount,
    0,
  );
  assert.equal(
    mortgage({ ...homeExample, rateType: "variable" }).result?.stress,
    3,
  );
  assert.equal(mortgage({ ...homeExample, years: 31 }).result, null);
  assert.ok(mortgage({ ...homeExample, area: "local", years: 31 }).result);
  assert.equal(mortgage({ ...homeExample, income: NaN }).result, null);
  assert.equal(mortgage({ ...homeExample, appraisal: 0 }).result, null);
});

test("DTI differentiates area, apartment, and first purchase", () => {
  for (const [area, apartment, ordinary, first] of [
    ["hot", true, 40, 60],
    ["hot", false, 40, 60],
    ["regulated", true, 50, 60],
    ["regulated", false, null, null],
    ["metro", true, 60, 60],
    ["metro", false, null, null],
    ["local", true, null, null],
    ["local", false, null, null],
  ] as const) {
    const s = { ...homeExample, area, apartment };
    const r = mortgage(s).result!;
    assert.equal(r.dti, ordinary);
    assert.equal(mortgage({ ...s, first: true }).result?.dti, first);
    assert.equal(
      r.limits.some((l) => l.label.includes("DTI")),
      ordinary !== null,
    );
    if (ordinary === null) {
      assert.equal(r.dtiMax, null);
      assert.equal(r.usedDti, null);
      assert.equal(r.dtiBudget, null);
    }
  }
});

test("DTI binds before non-bank DSR on a 1.2 billion won apartment", () => {
  const s = {
    ...homeExample,
    price: 12e8,
    income: 50e6,
    sector: "other" as const,
  };
  const r = mortgage(s).result!;
  assert.equal(r.dsrMax, 436377513);
  assert.equal(r.dtiMax, 349101928);
  assert.equal(r.amount, r.dtiMax);
  assert.equal(r.loan.amount, r.amount);
  assert.equal(r.cash, 850898072);
  assert.equal(r.monthly, 1666666);
  assert.ok(r.usedDti! <= 40);
  const first = mortgage({ ...s, first: true }).result!;
  assert.equal(first.dti, 60);
  assert.equal(first.amount, r.dsrMax);
  const exhausted = mortgage({ ...s, mortgageDebt: 20e6 }).result!;
  assert.equal(exhausted.dtiMax, 0);
  assert.ok(exhausted.dsrMax > 0);
  assert.equal(exhausted.amount, 0);
});

test("DTI excludes non-mortgage principal and the DSR stress premium", () => {
  const s = {
    ...homeExample,
    income: 60e6,
    mortgageDebt: 6e6,
    otherDebt: 6e6,
    otherInterest: 1.2e6,
  };
  const r = mortgage(s).result!;
  assert.equal(r.dsrDebt, 12e6);
  assert.equal(r.dtiDebt, 7.2e6);
  assert.equal(r.monthlyBudget, 1e6);
  assert.equal(r.dtiBudget, 1.4e6);
  const stressed = mortgage({ ...s, rateType: "variable" }).result!;
  assert.equal(stressed.dtiMax, r.dtiMax);
  assert.ok(stressed.dsrMax < r.dsrMax);
  assert.equal(
    stressed.usedDti,
    ((stressed.monthly * 12 + 7.2e6) / s.income) * 100,
  );
  assert.equal(mortgage({ ...s, otherInterest: 0 }).result?.dtiDebt, 6e6);
  assert.equal(
    mortgage({ ...s, otherInterest: s.otherDebt }).result?.dtiDebt,
    12e6,
  );
  for (const otherInterest of [null, -1, NaN, s.otherDebt + 1]) {
    assert.ok(mortgage({ ...s, otherInterest }).errors.otherInterest);
  }
  assert.equal(mortgage({ ...s, otherDebt: 0 }).result?.dtiDebt, 6e6);
  assert.equal(
    mortgage({ ...s, area: "local", otherInterest: null }).result?.dtiDebt,
    null,
  );
});
