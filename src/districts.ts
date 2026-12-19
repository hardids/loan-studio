import policy from "./policy.json" with { type: "json" };
import { provinceOf } from "./policyRules.ts";

// Only the province/city/ward projection enters the browser. Each saved policy
// carries its own directory, so a later boundary change cannot rewrite history.
export type Directory = Record<string, string>;
export type Designations = {
  hot: string[];
  regulated: string[];
  directory?: Directory;
};

function buildIndex(directory: Directory) {
  const aliases = new Map<string, string>();
  const scopes = new Map<string, string[]>();
  const names = new Map<string, string>();
  const codes = new Map<string, string>();
  for (const [code, full] of Object.entries(directory)) {
    const [province, ...rest] = full.split(" ");
    const short =
      provinceOf(province) ??
      province.replace(
        /(통합특별시|특별자치도|특별자치시|특별시|광역시|도)$/,
        "",
      );
    const key = [short, ...rest].join(" ");
    aliases.set(province, short);
    aliases.set(short, short);
    names.set(code, key);
    codes.set(key, code);
    scopes.set(key, []);
  }
  const parents = new Set(
    [...codes.keys()].map((name) => name.split(" ").slice(0, -1).join(" ")),
  );
  for (const key of codes.keys()) {
    if (parents.has(key)) continue;
    const parts = key.split(" ");
    for (let i = 1; i <= parts.length; i++)
      scopes.get(parts.slice(0, i).join(" "))?.push(key);
  }
  // Postcode services can still return pre-merger names.
  for (const old of ["전남", "광주"]) {
    if (scopes.has(old)) continue;
    const previous = scopes
      .get("전남광주")
      ?.filter((key) => key.endsWith("구") === (old === "광주"));
    if (!previous?.length) continue;
    for (const key of previous) scopes.set(key.replace("전남광주", old), [key]);
    scopes.set(old, previous);
  }
  return { aliases, scopes, names, codes };
}

const cache = new WeakMap<Directory, ReturnType<typeof buildIndex>>();
function index(directory: Directory = policy.zones.directory) {
  let found = cache.get(directory);
  if (!found) {
    found = buildIndex(directory);
    cache.set(directory, found);
  }
  return found;
}
export function districtProvince(name: string, directory?: Directory) {
  return index(directory).aliases.get(name) ?? provinceOf(name);
}
export function districtKeys(
  area: string,
  directory?: Directory,
): readonly string[] {
  return index(directory).scopes.get(area) ?? [];
}

export function validProvinceCount(
  province: string,
  count: number,
  directory?: Directory,
) {
  const keys = districtKeys(province, directory);
  return (
    count > 0 &&
    (count === keys.length ||
      count === new Set(keys.map((key) => key.split(" ")[1])).size)
  );
}

export function districtDesignations(
  list: Designations,
  directory = list.directory,
) {
  const result = new Map<string, "hot" | "regulated">();
  // When comparing regulations, align renames by stable ID and expand unchanged
  // blanket designations in the same geography on both sides.
  const current = index(directory);
  const previous = index(list.directory);
  for (const type of ["regulated", "hot"] as const) {
    for (const area of list[type]) {
      const code = previous.codes.get(area);
      const name = code ? (current.names.get(code) ?? area) : area;
      const keys = districtKeys(name, directory);
      for (const key of keys.length ? keys : [name]) result.set(key, type);
    }
  }
  return result;
}
