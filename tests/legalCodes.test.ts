import { test } from "node:test";
import assert from "node:assert/strict";
import registry from "../data/legal-codes.json" with { type: "json" };
import policy from "../src/policy.json" with { type: "json" };
import { resolveArea } from "../src/address.ts";
import { codeSource } from "../src/policyRules.ts";
import {
  readArchive,
  readLegalCodes,
  parseCodes,
  publishedCount,
  archiveUrl,
  validateCodes,
  codeChanges,
} from "../scripts/legal-codes.mjs";

// Synthetic CP949 ZIP with two active rows, a trailing space and a retired code.
const archive = Buffer.from(
  "UEsDBBQAAAgIAEZyk13mhHZmVgAAAIEAAAAgAAAA67KV7KCV64+Z7L2U65OcIOyghOyytOyekOujjC50eHTb+ffgkq37j9za+pRzJ5i54y3nsc8Hv+1fuescL5ehoQEUcO5Zu//9sfW7Nuw9zHlwx4HnIDmYLJKcwsF9289t3KEAV2NpaYmhZv/OA3827gBbw8sFAFBLAQIUABQAAAgIAEZyk13mhHZmVgAAAIEAAAAgAAAAAAAAAAAAAACAAQAAAADrspXsoJXrj5nsvZTrk5wg7KCE7LK07J6Q66OMLnR4dFBLBQYAAAAAAQABAE4AAACUAAAAAAA=",
  "base64",
);
const html = '법정동코드 총 <strong><font color="FF9900">2</font></strong>건';
const former = { "1199900000": "서울특별시 예전구" };

test("the official download form, archived CP949 text and live count use only active codes", async () => {
  const codes = await readLegalCodes(async (url: string, options?: object) => {
    if (url === codeSource) return html;
    assert.equal(url, archiveUrl);
    assert.deepEqual(options, { form: { codeseId: "법정동코드" }, zip: true });
    return archive;
  }, former);
  assert.deepEqual(codes, {
    "1100000000": "서울특별시",
    "1111000000": "서울특별시 종로구",
  });
  assert.equal(publishedCount(html.replace(">2<", ">20,560<")), 20560);
  assert.throws(() => publishedCount(html + html));
  assert.throws(() => publishedCount("서비스 점검 중"));
});
test("a damaged ZIP, changed schema, invalid codes, duplicates, missing totals and absent retirements fail", async () => {
  const bad = Buffer.from(archive);
  const dir = bad.indexOf(Buffer.from([0x50, 0x4b, 1, 2]));
  assert.ok(dir > 0);
  bad[dir + 16] ^= 1;
  await assert.rejects(readArchive(bad), /손상/);
  await assert.rejects(readArchive(archive.subarray(0, 80)));
  const text = await readArchive(archive);
  for (const sample of [
    text.replace("폐지여부", "신규열"),
    text.replace("1100000000", "11xxxx0000"),
    text.replace("1111000000", "1100000000"),
    text.replace("폐지\r", "보류\r"),
    text.replace("1199900000", "1199800000"),
  ])
    assert.throws(() => parseCodes(sample, 2, former));
  assert.throws(() => parseCodes(text, 3, former));
});
test("the committed directory matches the full verified source and every leaf resolves", () => {
  const directory = validateCodes(registry.codes, registry.codes);
  assert.deepEqual(directory, policy.zones.directory);
  const parents = new Set(
    Object.values(directory).map((name) =>
      name.split(" ").slice(0, -1).join(" "),
    ),
  );
  for (const name of Object.values(directory)) {
    if (parents.has(name)) continue;
    const [sido, ...parts] = name.split(" ");
    assert.ok(
      resolveArea({ sido, sigungu: parts.join(" "), address: name }),
      name,
    );
  }
  for (const [i, entry] of registry.entries.entries()) {
    assert.ok(entry.changes.length > 0);
    if (i) assert.ok(entry.at < registry.entries[i - 1].at);
  }
});
test("a missing parent, ambiguous name or large truncation cannot be published", () => {
  const codes: Record<string, string> = { ...registry.codes };
  const child = Object.keys(codes).find((k) => !k.endsWith("00000"))!;
  const parent = child.slice(0, 5) + "00000";
  assert.throws(() =>
    validateCodes({ ...codes, [child]: "가상시 다른구 변경동" }, codes),
  );
  assert.throws(() =>
    validateCodes({ ...codes, [child]: codes[parent] }, codes),
  );
  const village = Object.keys(codes).find((k) => !k.endsWith("00"))!;
  const withoutTown = { ...codes };
  delete withoutTown[village.slice(0, 8) + "00"];
  assert.throws(() => validateCodes(withoutTown, codes), /읍면/);
  const truncated = Object.fromEntries(Object.entries(codes).slice(0, 300));
  assert.throws(() => validateCodes(truncated, codes));
  delete codes[parent];
  assert.throws(() => validateCodes(codes, registry.codes));
});
test("a genuine rename, rekeying, addition and retirement are classified without guessing successors", () => {
  const a = {
    "1111000000": "서울특별시 종로구",
    "1111010100": "서울특별시 종로구 청운동",
    "2611000000": "부산광역시 중구",
  };
  const b = {
    "1111000000": "서울특별시 새이름구",
    "1111010101": "서울특별시 새이름구 새동",
    "2611100000": "부산광역시 중구",
  };
  const rows = codeChanges(a, b);
  assert.deepEqual(
    rows.map((r: { kind: string }) => r.kind),
    ["명칭 변경", "코드 변경", "폐지", "신설"],
  );
  assert.deepEqual(rows[1].after, ["2611100000", "부산광역시 중구"]);
  assert.deepEqual(
    codeChanges(a, Object.fromEntries(Object.entries(a).reverse())),
    [],
  );
});
