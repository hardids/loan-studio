import { test } from "node:test";
import assert from "node:assert/strict";
import {
  initial,
  canShorten,
  schedule,
  totals,
  budgetPrincipal,
  evaluate,
  fmt,
  validate,
  type Loan,
  type Extra,
} from "../src/loan.ts";

const extra: Extra = {
  month: 3,
  amount: 1000000,
  full: false,
  feeMode: "rate",
  fee: 1,
  shorten: false,
};
test("format fractional rates without rounding small differences to zero", () => {
  assert.equal(fmt(3.7501), "3.7501");
  assert.equal(fmt(1e-7), "0.0000001");
  assert.equal(fmt(1234567), "1,234,567");
});
test("half-won interest rounds up exactly, including repricing and the budget boundary", () => {
  const amount = 100_010_000;
  const loan: Loan = { ...initial, amount, rate: 4.02, method: "bullet" };
  const rows = schedule(loan);
  assert.ok(rows.every((r) => r.interest === 335_034));
  assert.equal(totals(rows).interest, 4_020_408);
  assert.equal(schedule({ ...loan, amount: amount - 1 })[0].interest, 335_033);
  assert.equal(schedule({ ...loan, amount: amount + 1 })[0].interest, 335_034);
  assert.equal(
    schedule({ ...loan, rate: 0, change: { month: 3, rate: 4.02 } })[2]
      .interest,
    335_034,
  );
  assert.equal(budgetPrincipal(amount + 335_033, 4.02, 1), amount - 1);
  assert.equal(budgetPrincipal(amount + 335_034, 4.02, 1), amount);
  const withFee = schedule({
    ...loan,
    extra: { ...extra, amount: 2500, fee: 4.02 },
  });
  assert.equal(withFee[extra.month - 1].fee, 101);
});
test("all repayment methods agree with integer basis point calculations across the schedule", () => {
  for (const method of ["annuity", "principal", "bullet"] as const) {
    for (const points of [1, 201, 402, 583, 9999]) {
      let balance = 999_999_990_000;
      const rows = schedule({
        ...initial,
        amount: balance,
        method,
        months: 360,
        rate: points / 100,
      });
      for (const row of rows) {
        const product = BigInt(balance) * BigInt(points);
        const expected =
          product / 120000n + (product % 120000n >= 60000n ? 1n : 0n);
        assert.equal(row.interest, Number(expected));
        balance -= row.principal;
      }
      assert.equal(balance, 0);
    }
  }
});
test("interest-free schedule", () => {
  const rows = schedule({ ...initial, amount: 12000000, rate: 0 });
  assert.equal(rows.length, 12);
  assert.ok(rows.every((r) => r.regular === 1000000 && r.interest === 0));
  assert.equal(rows.at(-1)?.balance, 0);
});
test("term reduction is only available for partial annuity repayment after grace", () => {
  const s = { ...initial, extra: { ...extra, amount: 5000000, shorten: true } };
  assert.ok(canShorten(s));
  assert.equal(schedule(s).length, 10);
  for (const changed of [
    { ...s, method: "principal" as const },
    { ...s, method: "bullet" as const },
    { ...s, grace: extra.month },
  ]) {
    assert.equal(canShorten(changed), false);
    assert.equal(schedule(changed).length, 12);
  }
  assert.equal(canShorten({ ...s, extra: { ...s.extra, full: true } }), false);
});

test("a prepayment valid after repricing can be infeasible at the original rate", () => {
  const s = {
    ...initial,
    amount: 3e8,
    months: 360,
    rate: 2,
    extra: { ...extra, month: 120, amount: 240000000 },
  };
  const higher = evaluate({ ...s, change: { month: 13, rate: 6 } });
  assert.equal(higher.rows[119].extra, 240000000);
  assert.equal(evaluate(s).rows.length, 0);
  assert.match(evaluate(s).errors.extraAmount!, /219,192,442/);
  assert.ok(
    evaluate({ ...initial, amount: 2, rate: 0, extra }).errors.extraAmount,
  );
});
test("bullet loan settles the principal and last interest together", () => {
  const rows = schedule({
    ...initial,
    method: "bullet",
    amount: 12000000,
    rate: 12,
  });
  assert.ok(rows.slice(0, 11).every((r) => r.regular === 120000));
  assert.equal(rows[11].total, 12120000);
  assert.equal(totals(rows).interest, 1440000);
});
test("grace boundary and repricing in grace", () => {
  const rows = schedule({
    ...initial,
    months: 24,
    grace: 6,
    change: { month: 4, rate: 6 },
  });
  assert.ok(rows.slice(0, 6).every((r) => r.principal === 0));
  assert.equal(rows[2].interest, 125000);
  assert.equal(rows[3].interest, 150000);
  assert.ok(rows[6].principal > 0);
  assert.equal(rows.length, 24);
});
test("term reduction preserves installment; payment reduction preserves maturity", () => {
  const s = { ...initial, extra: { ...extra, amount: 6000000 } };
  const keep = schedule(s),
    short = schedule({ ...s, extra: { ...s.extra, shorten: true } });
  assert.equal(keep.length, 12);
  assert.ok(keep[3].regular < keep[2].regular);
  assert.equal(short[3].regular, short[2].regular);
  assert.ok(short.length < 12);
  assert.equal(short[2].fee, 60000);
});
test("full payment uses remaining principal after regular due and new rate", () => {
  const rows = schedule({
    ...initial,
    extra: { ...extra, full: true },
    change: { month: 3, rate: 12 },
  });
  assert.equal(rows.length, 3);
  assert.equal(rows[2].interest, Math.round(rows[1].balance * 0.01));
  assert.equal(rows[2].extra, rows[1].balance - rows[2].principal);
  assert.equal(rows[2].balance, 0);
  assert.equal(
    schedule({
      ...initial,
      extra: { ...extra, full: true },
      change: { month: 4, rate: 90 },
    }).length,
    3,
  );
});
test("negative net savings and validation of excess or zero remaining balance", () => {
  const rows = schedule({
    ...initial,
    extra: { ...extra, feeMode: "fixed", fee: 2000000 },
  });
  assert.ok(
    totals(schedule(initial)).interest -
      totals(rows).interest -
      totals(rows).fee <
      0,
  );
  assert.ok(
    evaluate({ ...initial, extra: { ...extra, amount: initial.amount } }).errors
      .extraAmount,
  );
  assert.ok(
    evaluate({ ...initial, extra: { ...extra, month: 12, full: true } }).errors
      .extraAmount,
  );
  assert.ok(validate({ ...initial, months: 6, grace: 6 }).grace);
});
test("accounting invariants across methods, durations, events and rates", () => {
  for (const method of ["annuity", "principal", "bullet"] as const)
    for (const rate of [0, 3.95, 12])
      for (const months of [2, 24, 360])
        for (const shorten of [true, false]) {
          const s: Loan = {
            ...initial,
            method,
            rate,
            months,
            grace: 1,
            extra: { ...extra, month: 1, shorten },
            change: { month: 2, rate: 2.9 },
          };
          const { rows, errors } = evaluate(s);
          assert.deepEqual(errors, {});
          assert.equal(rows.at(-1)?.balance, 0);
          assert.equal(
            rows.reduce((v, r) => v + r.principal + r.extra, 0),
            s.amount,
          );
          assert.equal(
            totals(rows).total,
            s.amount + totals(rows).interest + totals(rows).fee,
          );
          for (const r of rows)
            assert.equal(r.total, r.principal + r.interest + r.extra + r.fee);
        }
});
test("budget inversion gives a feasible maximum including the final installment", () => {
  for (const months of [1, 12, 360])
    for (const rate of [0, 5, 15])
      for (const budget of [1, 100, 1000000]) {
        const amount = budgetPrincipal(budget, rate, months);
        const rows = schedule({ ...initial, amount, rate, months });
        assert.ok(rows.every((r) => r.regular <= budget));
        assert.ok(
          schedule({ ...initial, amount: amount + 1, rate, months }).some(
            (r) => r.regular > budget,
          ),
        );
      }
});
