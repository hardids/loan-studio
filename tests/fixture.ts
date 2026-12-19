import notice from "./fixtures/2026h2.json" with { type: "json" };
import { mortgage as calculate, type Mortgage } from "../src/mortgage.ts";
import {
  stressFor as price,
  withinStressWindow as inPeriod,
} from "../src/stress.ts";

// Fixed reference values keep the 2026 H2 examples independent of later notices.
export const mortgage = (s: Mortgage) =>
  calculate(s, notice.stress, notice.credit);
export const stressFor = (s: Mortgage) => price(s, notice.stress);
export const withinStressWindow = (now: number) => inPeriod(now, notice.stress);
export const regions = notice.zones;
