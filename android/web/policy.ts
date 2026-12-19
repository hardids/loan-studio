import { z } from "zod";
import { districtKeys } from "../../src/districts.ts";
import { supervisors } from "../../src/creditSources.ts";

// This is a reader for the existing public document, not a second set of
// lending rules. An incompatible schema must never replace the bundled one.
const id = z.int().positive();
const percent = z.number().min(0).max(100);
const date = z.iso.date();
const time = z.iso.datetime();
const weights = z.array(percent).length(3);
const stressRegion = z.strictObject({
  stage: id,
  base: percent,
  basic: percent,
  mixed: weights,
  periodic: weights,
});
const zoneName = z.string().trim().min(1).max(100);
const zones = z
  .strictObject({
    checkedAt: time,
    hot: z.array(zoneName),
    regulated: z.array(zoneName),
    directory: z.record(z.string().regex(/^\d{5}00000$/), zoneName),
  })
  .refine(({ directory, hot, regulated }) => {
    const names = Object.values(directory);
    if (names.length < 200 || new Set(names).size !== names.length)
      return false;
    if (
      !["서울특별시", "인천광역시", "경기도"].every((name) =>
        names.includes(name),
      )
    )
      return false;
    return [...hot, ...regulated].every(
      (area) => districtKeys(area, directory).length > 0,
    );
  });
const bands = z
  .array(z.strictObject({ through: id.nullable(), amount: id }))
  .min(1)
  .refine((list) =>
    list.every((band, index) =>
      index === list.length - 1
        ? band.through === null
        : band.through !== null &&
          band.through > (list[index - 1]?.through ?? 0),
    ),
  );
const rules = z.strictObject({
  zones,
  stress: z
    .strictObject({
      checkedAt: time,
      published: date,
      from: date,
      through: date,
      fscId: id,
      capital: stressRegion,
      local: stressRegion,
    })
    .refine((s) => s.from <= s.through),
  credit: z.strictObject({
    checkedAt: time,
    guidance: z
      .strictObject({ id, from: date, through: date })
      .refine((s) => s.from <= s.through),
    laws: z
      .array(z.strictObject({ revision: id, from: date, file: id }))
      .length(supervisors.length),
    ltv: z.strictObject({
      ordinary: percent,
      regulated: percent,
      firstMetro: percent,
      firstLocal: percent,
    }),
    dti: z.strictObject({
      hot: percent,
      regulated: percent,
      metro: percent,
      first: percent,
    }),
    dsr: z.strictObject({ bank: percent, other: percent }),
    bands,
    first: z.strictObject({
      cap: id,
      moveInMonths: id,
      rights: z.boolean(),
      youth: z.boolean(),
      review: z.boolean(),
      inherited: z.boolean(),
      landPermit: z.boolean(),
    }),
  }),
});
const documentSchema = rules.extend({
  history: z.strictObject({
    since: time,
    entries: z.array(z.strictObject({ at: time, before: rules, after: rules })),
  }),
});
export type Policy = z.infer<typeof documentSchema>;
export const cacheKey = "loan-studio.public-policy.v1";
export const source =
  "https://raw.githubusercontent.com/hardids/loan-studio/main/src/policy.json";
const sections = ["credit", "zones", "stress"] as const;

export function validatePolicy(input: unknown, previous: Policy): Policy {
  const next = documentSchema.parse(input);
  const entries = next.history.entries;
  if (
    sections.some(
      (key) =>
        Date.parse(next[key].checkedAt) < Date.parse(previous[key].checkedAt),
    )
  )
    throw new Error("Older policy");
  if (
    next.history.since !== previous.history.since ||
    entries.length < previous.history.entries.length ||
    entries.some(
      (e, i) => i > 0 && Date.parse(e.at) >= Date.parse(entries[i - 1].at),
    ) ||
    previous.history.entries.some(
      (entry, index) =>
        entries[index + entries.length - previous.history.entries.length].at !==
        entry.at,
    )
  )
    throw new Error("Inconsistent history");
  return next;
}

export function readCache(bundled: Policy): Policy {
  try {
    const stored = localStorage.getItem(cacheKey);
    return stored ? validatePolicy(JSON.parse(stored), bundled) : bundled;
  } catch {
    return bundled;
  }
}

export async function downloadPolicy(previous: Policy, timeout: number) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(source, {
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
      cache: "no-store",
      signal: controller.signal,
    });
    if (!response.ok) throw new Error("Policy unavailable");
    const next = validatePolicy(await response.json(), previous);
    const updated = sections.some(
      (key) =>
        Date.parse(next[key].checkedAt) > Date.parse(previous[key].checkedAt),
    );
    if (!updated) return previous;
    localStorage.setItem(cacheKey, JSON.stringify(next));
    return next;
  } finally {
    clearTimeout(timer);
  }
}
