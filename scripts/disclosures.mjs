import { parse } from "parse5";
import { premium, provinceOf } from "../src/policyRules.ts";
import { validGyeonggi } from "../src/address.ts";

function ensure(condition, message) {
  if (!condition) throw new Error(message);
}
function compact(text) {
  return text.replace(/\s+/g, "");
}
const attr = (node, name) =>
  node.attrs?.find((a) => a.name === name)?.value ?? "";
const children = (node) => node.childNodes?.filter((n) => n.tagName) ?? [];
function find(root, tag, className) {
  const result = [];
  const stack = [root];
  while (stack.length) {
    const node = stack.pop();
    if (!node || ["script", "style", "template"].includes(node.tagName))
      continue;
    if (
      (!tag || node.tagName === tag) &&
      (!className || attr(node, "class").split(/\s+/).includes(className))
    )
      result.push(node);
    stack.push(...children(node).reverse());
  }
  return result;
}
function content(node) {
  if (!node || ["script", "style", "template"].includes(node.tagName))
    return "";
  if (node.nodeName === "#text") return node.value;
  return node.childNodes?.map(content).join("") ?? "";
}
function rows(table) {
  return find(table, "tr").map((tr) =>
    children(tr)
      .filter((cell) => ["td", "th"].includes(cell.tagName))
      .map((cell) => compact(content(cell))),
  );
}
function date(input) {
  const iso = input.replaceAll("/", "-");
  const value = Date.parse(iso);
  ensure(
    /^\d{4}-\d\d-\d\d$/.test(iso) &&
      Number.isFinite(value) &&
      new Date(value).toISOString().slice(0, 10) === iso,
    "유효하지 않은 공시 날짜",
  );
  return iso;
}
function parseDistricts(text) {
  const parts = text
    .trim()
    .replace(/\s+/g, " ")
    .match(
      /^\(([가-힣]+)\)\s*(.+?)\s*\((\d+)개\s*(?:자치구|지역|시군구|시·군·구|시|구)\)$/,
    );
  const province = parts && provinceOf(parts[1]);
  ensure(
    province && Number(parts[3]) > 0,
    "국토부 지역 표기 또는 지역 수 확인 필요",
  );
  const [, , names, count] = parts;
  if (/^전\s*(?:지역|역)$/.test(names)) {
    ensure(
      province !== "서울" || Number(count) === 25,
      "서울 전역 자치구 수 변경",
    );
    return [province];
  }
  const result = [];
  for (const item of names.split(",")) {
    const group = item
      .trim()
      .replace(/특례시/g, "시")
      .split(/\s*·\s*/);
    const city = group[0].match(/^([가-힣]+시) [가-힣]+구$/)?.[1];
    for (const [index, name] of group.entries()) {
      const district =
        index && city && /^[가-힣]+구$/.test(name) ? city + " " + name : name;
      ensure(
        /^[가-힣]{1,10}[시군구](?: [가-힣]{1,10}구)?$/.test(district) &&
          (province !== "경기" || validGyeonggi(district, true)),
        "시군구 미만 또는 미지원 행정구역",
      );
      result.push(province + " " + district);
    }
  }
  ensure(result.length === Number(count), "국토부 명시 지역 수 불일치");
  return result;
}

export function parseZones(html) {
  const root = find(parse(html), "div").find(
    (node) => attr(node, "id") === "gyujeDiv",
  );
  const boxes = find(root, null, "gyuje-box").filter(
    (node) => find(node, "h2").length,
  );
  const headings = boxes.flatMap((box) => find(box, "h2"));
  ensure(
    headings.length > 0 &&
      headings.length === boxes.flatMap((box) => find(box, "ul")).length,
    "국토부 지정 목록 구조 변경",
  );
  const result = { hot: [], regulated: [] };
  for (const title of headings) {
    const label = compact(content(title));
    const key = {
      조정대상지역및투기과열지구: "hot",
      투기과열지구: "hot",
      조정대상지역: "regulated",
    }[label];
    const siblings = children(title.parentNode);
    const ul = siblings[siblings.indexOf(title) + 1];
    const list = ul && children(ul);
    ensure(
      Object.hasOwn(result, key) &&
        ul?.tagName === "ul" &&
        list.length &&
        list.every((n) => n.tagName === "li"),
      "국토부 지정 유형 또는 형식 변경",
    );
    for (const item of list) result[key].push(...parseDistricts(content(item)));
  }
  for (const values of Object.values(result)) {
    ensure(new Set(values).size === values.length, "국토부 중복 지역");
    values.sort();
  }
  // A district in both lists uses the stricter designation.
  result.regulated = result.regulated.filter(
    (item) => !result.hot.includes(item),
  );
  return result;
}

export function validateZoneChange(before, next) {
  const entries = (list) => [
    ...list.hot.map((x) => "hot " + x),
    ...list.regulated.map((x) => "regulated " + x),
  ];
  const a = entries(before),
    b = entries(next);
  const removed = a.filter((x) => !b.includes(x));
  const added = b.filter((x) => !a.includes(x));
  ensure(
    b.length &&
      removed.length <= Math.max(2, a.length / 2) &&
      added.length <= 30,
    "대규모 지정 변경 또는 목록 누락 확인 필요",
  );
  ensure(
    ![...before.hot, ...before.regulated].some(
      (x) =>
        !x.includes(" ") &&
        ![...next.hot, ...next.regulated].some(
          (y) => y === x || y.startsWith(x + " "),
        ),
    ),
    "시도 전체 지정 누락 확인 필요",
  );
  return { added, removed };
}

// Only accept numeric release IDs. Never follow page-supplied URLs.
export function releaseIds(html, previous) {
  const ids = find(parse(html), null, "subject")
    .flatMap((node) => find(node, "a"))
    .map((node) => attr(node, "href"))
    .filter((url) => url.startsWith("/no010101/"))
    .map((url) => {
      const match = url.match(/^\/no010101\/(\d{4,8})(?:\?|$)/);
      ensure(match, "금융위 보도자료 링크 변경");
      return Number(match[1]);
    });
  ensure(
    ids.includes(previous),
    "금융위 검색 목록에서 기존 적용 공시를 확인할 수 없음",
  );
  return [...new Set(ids.filter((id) => id >= previous))].sort((a, b) => b - a);
}
function policyDate(text) {
  const parts = text.match(/^[‘’']?(\d{2}|\d{4})\.(\d{1,2})\.(\d{1,2})\.?일?$/);
  ensure(parts, "금융위 적용일 형식 변경");
  return date(
    [
      parts[1].length === 2 ? "20" + parts[1] : parts[1],
      parts[2].padStart(2, "0"),
      parts[3].padStart(2, "0"),
    ].join("-"),
  );
}
function stages(row) {
  const entries = row
    .map((value) => value.match(/^(\d)단계(\d{1,3})%$/))
    .filter(Boolean);
  ensure(entries.length === 2, "금융위 단계별 기본 비율 확인 필요");
  return entries.map(([, stage, basic]) => ({
    stage: Number(stage),
    basic: Number(basic),
  }));
}
function weight(cell, stage) {
  const entries = [...cell.matchAll(/(\d)단계(\d{1,3})%/g)];
  const found = entries.filter((m) => Number(m[1]) === stage);
  ensure(
    entries.map((m) => m[0]).join("") === cell &&
      found.length === 1 &&
      Number(found[0][2]) <= 100,
    "금융위 상품 유형별 비율 확인 필요",
  );
  return Number(found[0][2]);
}

export function parseRelease(html, today) {
  const root = parse(html);
  const tables = find(root, "table");
  const regions = tables.filter((t) => {
    const text = compact(content(t));
    return text.includes("기본적용비율") && text.includes("스트레스금리");
  });
  const products = tables.filter((t) => {
    const text = compact(content(t));
    return (
      text.includes("혼합형") &&
      text.includes("주기형") &&
      text.includes("변동형")
    );
  });
  if (!regions.length && !products.length) {
    const text = compact(content(find(root, "body")[0]));
    ensure(
      text.includes("스트레스DSR") &&
        !/스트레스(?:DSR|금리).{0,50}(?:단계|적용비율|변경|강화|완화|시행|연장|조정)/.test(
          text,
        ),
      "금융위 신규 공시의 적용표 확인 필요",
    );
    return null;
  }
  ensure(
    regions.length === 1 && products.length === 1,
    "금융위 공시표 누락 또는 중복",
  );
  const published = date(
    content(find(find(root, null, "day")[0], "span")[0]).trim(),
  );
  const [dates, headers, capital, local] = rows(regions[0]);
  ensure(
    dates.length === 3 &&
      dates[1] === "현행" &&
      headers.length === 6 &&
      capital[0] === "주담대" &&
      capital[1] === "수도권·규제지역" &&
      local[0] === "지방(규제지역外)",
    "금융위 지역 구분 변경",
  );
  const period = dates[2].split("~").map(policyDate);
  const [from, through] = period;
  ensure(
    period.length === 2 &&
      published <= today &&
      published <= from &&
      from <= through &&
      today <= through,
    "금융위 적용 기간 확인 필요",
  );
  const next = today >= from;
  const [titles, bands, , mixed, periodic] = rows(products[0]);
  ensure(
    titles[1] === "변동형" &&
      bands.join("|") === "5년미만|30%미만|30~50%|50~70%|70%이상" &&
      mixed.length === 8 &&
      mixed[1] === "혼합형" &&
      mixed[2] === "100%" &&
      mixed[3] === "100%" &&
      mixed[7] === "0%(스트레스금리미적용)" &&
      periodic.length === 4 &&
      periodic[0] === "주기형",
    "금융위 금리 유형·만기 구간 변경",
  );
  function rule(row) {
    const { stage, basic } = stages(row)[next ? 1 : 0];
    ensure(
      stage > 0 && basic > 0 && basic <= 100,
      "금융위 기본 비율 범위 확인 필요",
    );
    return {
      stage,
      basic,
      mixed: mixed.slice(4, 7).map((c) => weight(c, stage)),
      periodic: periodic.slice(1).map((c) => weight(c, stage)),
    };
  }
  const currentBase = (text) => {
    const match = text.match(/^(?:\d{1,2}\.\d{1,2}대책)?(\d+(?:\.\d{1,2})?)%$/);
    ensure(match, "금융위 기준 금리 형식 변경");
    return Number(match[1]);
  };
  if (next)
    ensure(
      /은행연합회고시예정/.test(capital[5]) && local.length === 4,
      "금융위 차기 금리 확인 필요",
    );
  return {
    from: next ? from : null,
    through: next ? through : null,
    nextStart: from,
    capital: { ...rule(capital), base: next ? null : currentBase(capital[2]) },
    local: { ...rule(local), base: next ? null : currentBase(local[1]) },
  };
}

function bankTable(table, heading) {
  const [ratio, periods, areas, rates] = table;
  const region = "수도권·규제지역|비수도권(규제지역外)";
  const term = heading + "대출만기";
  ensure(
    table.length === 4 &&
      ratio.join("|") ===
        [
          heading,
          term + "<30%",
          "30%≤" + term + "<50%",
          "50%≤" + term + "<70%",
          "70%≤" + term,
        ].join("|") &&
      periods.join("|") ===
        "예)30년만기기준|5년이상~9년미만|9년이상~15년미만|15년이상~21년미만|21년이상" &&
      areas.join("|") ===
        ["실제적용스트레스금리", region, region, region, "미적용"].join("|") &&
      rates.length === 6 &&
      rates.every((x) => /^\d+(?:\.\d{1,2})?%$/.test(x)),
    "은행연합회 적용표 형식·구간 변경",
  );
  return rates.map((rate) => Number(rate.slice(0, -1)));
}

export function parseBank(html, today) {
  const root = parse(html);
  const history = find(root, "table", "resultList_ty02").filter(
    (t) => rows(t)[0]?.join("|") === "공시일|적용기간|스트레스금리",
  );
  ensure(history.length === 1, "은행연합회 공시 이력 확인 불가");
  const records = rows(history[0])
    .slice(1)
    .map((row) => {
      ensure(
        row.length === 3 && row[1].split("~").length === 2,
        "은행연합회 공시 형식 변경",
      );
      const [from, through] = row[1].split("~").map(date);
      const published = date(row[0]);
      ensure(
        from <= through && published <= from,
        "은행연합회 공시 날짜 확인 필요",
      );
      return { from, through, published, detail: row[2] };
    });
  const active = records.filter(
    (row) => row.from <= today && today <= row.through,
  );
  ensure(active.length === 1, "현재 적용할 은행연합회 공시 누락 또는 중복");
  const { published, from, through, detail } = active[0];
  const latest = compact(content(find(root, "p", "item")[0])).match(
    /공시일:(\d{4})\.(\d\d)\.(\d\d)\./,
  );
  ensure(
    latest && latest.slice(1).join("-") === published,
    "은행연합회 적용표의 기준일 불일치",
  );
  const rates = detail.match(
    /^(\d+(?:\.\d{1,2})?)\*단,‘?수도권·규제지역주택담보대출의경우(\d+(?:\.\d{1,2})?)%지방\(규제지역外\)주택담보대출의경우(\d+(?:\.\d{1,2})?)%$/,
  );
  ensure(rates, "은행연합회 지역별 차등 기준 확인 필요");
  const [base, capital, local] = rates.slice(1).map(Number);
  ensure(
    [base, capital, local].every((x) => x > 0 && x <= 10),
    "은행연합회 가산금리 범위 확인 필요",
  );
  const variable = compact(content(find(root, "body")[0])).match(
    /변동형:금리변동주기가5년미만인상품-산출된스트레스금리를그대로\(([\d.]+)%또는([\d.]+)%\)적용/,
  );
  ensure(
    variable &&
      Number(variable[1]) === capital &&
      Number(variable[2]) === local,
    "은행연합회 변동형 적용 금리 불일치",
  );
  const tables = find(root, "table", "stress_loan");
  ensure(tables.length === 2, "은행연합회 상품별 금리표 누락");
  return {
    published,
    from,
    through,
    base,
    capital,
    local,
    mixed: bankTable(rows(tables[0]), "고정금리기간"),
    periodic: bankTable(rows(tables[1]), "금리변동주기"),
    upcoming: records
      .map((row) => row.from)
      .filter((d) => d > today)
      .sort()[0],
  };
}

export function reconcile(bank, fsc, fscId, previous) {
  const { published, from, through } = bank;
  ensure(
    published >= previous.published &&
      from >= previous.from &&
      fscId >= previous.fscId,
    "이전 공시로 회귀할 수 없음",
  );
  ensure(
    fsc.from
      ? from >= fsc.from && through <= fsc.through
      : through < fsc.nextStart,
    "금융위와 은행연합회 적용 기간 불일치",
  );
  const result = { published, from, through, fscId };
  for (const [index, key] of ["capital", "local"].entries()) {
    const { stage, basic, mixed, periodic } = fsc[key];
    const base = fsc[key].base ?? (key === "local" ? bank.base : bank.capital);
    ensure(
      premium(base, basic, 100) === bank[key],
      "금융위와 은행연합회 지역별 금리 불일치",
    );
    for (const type of ["mixed", "periodic"]) {
      ensure(
        fsc[key][type].every(
          (weight, band) =>
            premium(base, basic, weight) === bank[type][2 * band + index],
        ),
        "금융위와 은행연합회 상품별 금리 불일치",
      );
    }
    result[key] = { stage, base, basic, mixed, periodic };
  }
  return result;
}
