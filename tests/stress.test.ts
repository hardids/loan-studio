import assert from "node:assert/strict";
import test from "node:test";
import {
  homeExample,
  mortgage,
  updateMortgage,
  type Mortgage,
} from "../src/mortgage.ts";
import { stressFor, withinStressWindow } from "../src/stress.ts";
import { budgetPrincipal, schedule } from "../src/loan.ts";

const third: Mortgage = { ...homeExample, rateType: "variable" };
const second: Mortgage = { ...third, area: "local" };

test("fixed, variable and address groups follow the 2026 H2 notice in both sectors", () => {
  for (const sector of ["bank", "other"] as const)
    for (const area of ["metro", "hot", "regulated", "local"] as const)
      for (const first of [false, true]) {
        const s = { ...third, sector, area, first };
        const r = mortgage(s).result!;
        assert.equal(r.stress, area === "local" ? 0.75 : 3);
        assert.equal(r.assessedRate, 4 + r.stress);
        assert.equal(r.pricing.rule.stage, area === "local" ? 2 : 3);
        assert.equal(
          mortgage({ ...s, rateType: "fixed", stressOverride: 3 }).result!
            .stress,
          0,
        );
      }
});

test("mixed and periodic rates use the 5-year floor and exact 30%, 50% and 70% boundaries", () => {
  // Term, period, capital mixed, capital periodic, regional mixed, regional periodic.
  for (const [years, periodYears, ...expected] of [
    [30, 3, 3, 3, 0.75, 0.75],
    [30, 5, 2.4, 1.2, 0.45, 0.225],
    [30, 8, 2.4, 1.2, 0.45, 0.225],
    [30, 9, 1.8, 0.9, 0.3, 0.15],
    [30, 14, 1.8, 0.9, 0.3, 0.15],
    [30, 15, 1.2, 0.6, 0.15, 0.075],
    [30, 20, 1.2, 0.6, 0.15, 0.075],
    [30, 21, 0, 0, 0, 0],
    [30, 30, 0, 0, 0, 0],
    [20, 6, 1.8, 0.9, 0.3, 0.15],
    [10, 5, 1.2, 0.6, 0.15, 0.075],
    [10, 7, 0, 0, 0, 0],
    [5, 4, 3, 3, 0.75, 0.75],
    [3, 3, 0, 0, 0, 0],
  ]) {
    const rates = [third, second].flatMap((s) =>
      (["mixed", "periodic"] as const).map(
        (rateType) =>
          mortgage({ ...s, rateType, years, periodYears }).result!.stress,
      ),
    );
    assert.deepEqual(rates, expected, `${periodYears}/${years} years`);
  }
  assert.equal(
    stressFor({ ...second, years: 50, periodYears: 15, rateType: "mixed" })
      ?.applied,
    0.3,
  );
});

test("stress changes DSR only and the reduction respects the other binding caps", () => {
  const base = { ...homeExample, price: 12e8, income: 50e6 };
  const before = mortgage(base).result!;
  const after = mortgage({ ...base, rateType: "mixed" }).result!;
  assert.equal(after.assessedRate, 6.4);
  assert.equal(after.dsrMax, budgetPrincipal(1666666, 6.4, 360));
  assert.equal(after.dsrBeforeStress, before.dsrMax);
  assert.equal(after.stressReduction, before.amount - after.amount);
  assert.ok(after.stressReduction > 0);
  assert.equal(after.dtiMax, before.dtiMax);
  assert.equal(after.ltvMax, before.ltvMax);
  assert.equal(after.loan.rate, 4);
  assert.equal(after.monthly, schedule({ ...after.loan, rate: 4 })[0].total);
  assert.ok(after.usedDsr <= after.dsr);
  const capped = mortgage({ ...third, price: 4e8 }).result!;
  assert.ok(capped.dsrMax < capped.dsrBeforeStress);
  assert.equal(capped.amount, capped.ltvMax);
  assert.equal(capped.stressReduction, 0);
  const partial = mortgage({
    ...base,
    sector: "other",
    rateType: "variable",
  }).result!;
  assert.equal(partial.stressReduction, partial.dtiMax! - partial.amount);
});

test("reject stale or invalid rate inputs and clear bank quotes only on product or address changes", () => {
  const custom = { ...third, stressOverride: 0.8 };
  assert.equal(mortgage(custom).result?.stress, 0.8);
  assert.equal(mortgage({ ...custom, stressOverride: 0 }).result?.stress, 0);
  assert.equal(updateMortgage(custom, { income: 90e6 }).stressOverride, 0.8);
  for (const patch of [
    { area: "local" },
    { sector: "other" },
    { rateType: "mixed" },
    { years: 15 },
    { periodYears: 10 },
    { rate: 3 },
    { apartment: false },
    { address: { label: "다른 단지", district: "서울", resolved: true } },
  ] as Partial<Mortgage>[]) {
    assert.equal(updateMortgage(custom, patch).stressOverride, null);
  }
  for (const value of [0, -1, 31, NaN, Infinity]) {
    assert.ok(
      mortgage({ ...third, rateType: "periodic", periodYears: value }).errors
        .periodYears,
    );
  }
  for (const value of [-1, 97, NaN, Infinity]) {
    assert.ok(
      mortgage({ ...custom, stressOverride: value }).errors.stressOverride,
    );
  }
  assert.ok(mortgage({ ...third, rate: 98 }).errors.rate);
  assert.equal(mortgage({ ...third, rate: 97 }).result?.assessedRate, 100);
  const unknown = {
    ...custom,
    address: { label: "불명", district: "경기", resolved: false },
  };
  assert.equal(stressFor(unknown), null);
  assert.equal(mortgage(unknown).result, null);
});

test("policy validity uses Korea time at the half-year rollover", () => {
  assert.equal(withinStressWindow(Date.parse("2026-06-30T14:59:59Z")), false);
  assert.equal(withinStressWindow(Date.parse("2026-06-30T15:00:00Z")), true);
  assert.equal(withinStressWindow(Date.parse("2026-12-31T14:59:59Z")), true);
  assert.equal(withinStressWindow(Date.parse("2026-12-31T15:00:00Z")), false);
});
