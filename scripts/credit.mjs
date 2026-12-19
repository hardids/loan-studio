import { isDeepStrictEqual } from "node:util";
import { parse } from "parse5";
import { extractText } from "unpdf";
import {
  attr,
  compact,
  content,
  date,
  ensure,
  find,
  rows,
} from "./document.mjs";
import { guidancePage, lawPdf, supervisors } from "../src/creditSources.ts";

const agency = "https://better.fsc.go.kr";
const registry =
  agency + "/fsc_new/status/adminMap/selectOpertnList.do?actCd=R";
const law = "https://www.law.go.kr";
const title = "주택담보대출에대한리스크관리기준";

// Use only one unambiguous match in the applicable section, never a nearby number.
function one(text, pattern, label) {
  const found = [...text.matchAll(new RegExp(pattern.source, "g"))];
  ensure(found.length === 1, label + " 누락 또는 중복");
  return found[0].slice(1);
}
function calendar(text) {
  const [y, m, d] = text.split(".");
  return date(
    [
      y.length === 2 ? "20" + y : y,
      m.padStart(2, "0"),
      d.padStart(2, "0"),
    ].join("-"),
  );
}
function ratio(text) {
  const value = Number(text);
  ensure(
    Number.isInteger(value) && value > 0 && value <= 100,
    "비율 범위 확인 필요",
  );
  return value;
}
function won(text) {
  const value = Number(text);
  ensure(
    /^\d{1,4}(?:\.\d{1,2})?$/.test(text) && value > 0,
    "금액 단위 확인 필요",
  );
  return Math.round(value * 1e8);
}

export function parseAnnex(text, annex) {
  const body = compact(text);
  ensure(
    body.startsWith("<별표" + annex + ">") &&
      /주택관련담보대출등에대한(?:리스크|위험)관리기준/.test(body),
    "감독규정 별표 불일치",
  );
  const [ordinary, regulated] = one(
    body,
    /신규주택담보대출취급시담보인정비율을(\d+)%\(규제지역의경우(\d+)%\)이내/,
    "일반 LTV",
  );
  const [first, cap] = one(
    body,
    /생애최초주택구매자의주택구입목적주택담보대출의경우에는담보인정비율을(\d+)%이내에서취급할수있다\.다만,이경우주택담보대출금액은([\d.]+)억원을초과할수없다/,
    "생애최초 LTV 및 상한",
  );
  ensure(
    /세대구성원모두가과거에[나다]목에따른주택을소유한사실이없는자를말한다/.test(
      body,
    ),
    "생애최초 세대 요건 변경",
  );
  const [spec, hot, adjusted, metro] = one(
    body,
    /구분투기지역투기과열지구조정대상지역1\)수도권1\)2\)총부채상환비율(\d+)%이내(\d+)%이내(\d+)%이내(\d+)%이내주:1\)해당지역소재의아파트\(주상복합아파트포함\)담보대출에적용2\)투기지역,투기과열지구및조정대상지역을제외한수도권에한함/,
    "DTI 적용표",
  );
  ensure(spec === hot, "투기지역과 투기과열지구 비율 분리");
  const [bonus] = one(
    body,
    /생애최초주택구매자및규제지역내서민[ㆍ·]실수요자의주택구입목적주택담보대출을취급하는경우총부채상환비율(\d+)%이내/,
    "생애최초 DTI",
  );
  const [dsr] = one(
    body,
    /총대출액이1억원을초과\(대출신청금액포함,한도대출의경우한도금액기준\)하는차주에대해가계대출을취급하는경우,총부채원리금상환비율이(\d+)%를초과하지않는범위/,
    "차주 단위 DSR",
  );
  return {
    ltv: {
      ordinary: ratio(ordinary),
      regulated: ratio(regulated),
      first: ratio(first),
    },
    dti: {
      hot: ratio(hot),
      regulated: ratio(adjusted),
      metro: ratio(metro),
      first: ratio(bonus),
    },
    firstCap: won(cap),
    dsr: ratio(dsr),
  };
}

// Match all consecutive ranges, including the open-ended last band.
export function parseBands(labels, values) {
  const spans = [
    ...labels.matchAll(/(?:([\d.]+)억원초과~)?([\d.]+)억원(이하|초과)/g),
  ];
  const amounts = [...values.matchAll(/([\d.]+)억원/g)];
  ensure(
    spans.length >= 2 &&
      spans.length === amounts.length &&
      spans.map((m) => m[0]).join("") === labels &&
      amounts.map((m) => m[0]).join("") === values,
    "시가 구간과 한도 개수 불일치",
  );
  return spans.map(([, lower, upper, bound], i) => {
    const last = i === spans.length - 1;
    const previous = i ? won(spans[i - 1][2]) : 0;
    const amount = won(amounts[i][1]);
    ensure(
      last
        ? !lower && bound === "초과" && won(upper) === previous
        : bound === "이하" &&
            (lower ? won(lower) : 0) === previous &&
            won(upper) > previous,
      "시가 구간 단절 또는 중복",
    );
    ensure(
      !i || amount <= won(amounts[i - 1][1]),
      "시가별 한도 순서 확인 필요",
    );
    return { through: last ? null : won(upper), amount };
  });
}

function checkStart(body, pattern, today) {
  const [start] = one(body, pattern, "세부 조치 시행일");
  ensure(calendar(start) <= today, "세부 조치 시행일 미도래");
}

// Read the entire eligibility section. A new qualifier must not disappear just
// because the percentages and the already supported exceptions still match.
function firstEligibility(body) {
  const [section] = one(
    body,
    /\(\d+\)생애최초요건합리화관련(.{1,900}?)나[｢「]가계부채관리방안[｣」]/,
    "생애최초 인정 요건",
  );
  const scope =
    "□(적용대상)주택을구입하기위한목적으로주택담보대출을받는全금융권(새마을금고포함)의가계차주" +
    "ㅇ(주택구입목적)소유권보존등기또는소유권이전등기일로부터3개월이내에그주택에대해실행된대출뿐만아니라," +
    "-분양주택에대한중도금·잔금대출과재건축·재개발주택에대한이주비대출,추가분담금에대한중도금·잔금대출포함" +
    "□(규제내용)금융회사는차주의생애최초주택구매자해당여부를심사시세대구성원전원의주택소유이력";
  ensure(section.startsWith(scope), "생애최초 적용 대상 또는 심사 기준 변경");
  const conditions = section
    .slice(scope.length)
    .replace(
      /fsc\d+\/\d{4}-\d\d-\d{4}:\d\d\/문서보안을생활화합시다\.-\d+-$/,
      "",
    )
    .replace(/[「」]/g, (mark) => (mark === "「" ? "｢" : "｣"));
  const rights = "(분양권및재건축또는재개발지분등포함)";
  const youth =
    "ㅇ차주가｢청년미래보금자리론｣대출을취급하여구입한주택이있는경우해당주택의소유이력예외인정이가능";
  const review =
    "불가피한사유*가있는경우,금융회사여신심사위원회심사를거쳐주택소유이력의예외인정이가능";
  const inherited = "*(예)미성년당시주택지분상속등";
  const hasRights = conditions.startsWith(rights);
  const rule = (
    hasRights ? conditions.slice(rights.length) : conditions
  ).replace(/\.$/, "");
  const exceptions = "이없음을확인하되,";
  const hasYouth = rule.startsWith(exceptions + youth);
  const withReview =
    exceptions + (hasYouth ? youth + "하며,ㅇ그외" : "ㅇ") + review;
  const hasReview = rule === withReview || rule === withReview + inherited;
  ensure(
    rule === "이없음을확인한다" || rule === exceptions + youth || hasReview,
    "생애최초 자격 요건 변경 · 원문 검토 필요",
  );
  return {
    rights: hasRights,
    youth: hasYouth,
    review: hasReview,
    inherited: rule.endsWith(inherited),
  };
}

export function parseGuidance(text, today) {
  const body = compact(text).replace(/[‘’]/g, "'").replace(/‧/g, "·");
  ensure(
    body.includes(title) && body.includes("시행기간및경과조치"),
    "금융위 행정지도 본문 확인 필요",
  );
  checkStart(
    body,
    /주택구입목적주택담보대출의여신한도제한조치는'([\d.]+)일부터시행/,
    today,
  );
  checkStart(body, /생애최초요건합리화관련조치는'([\d.]+)일부터시행/, today);
  checkStart(
    body,
    /가계대출추가관리방안.{0,45}신규행정지도시행일\('([\d.]+)\)/,
    today,
  );
  checkStart(
    body,
    /가계대출관리강화방안.{0,45}신규행정지도시행일\('([\d.]+)\)/,
    today,
  );
  // Exclude the separate P2P, relocation, and business-purpose loan tables.
  const [labels, values] = one(
    body,
    /주택구입목적주택담보대출의여신한도제한□\(적용대상\)수도권·규제지역.{0,280}?全금융권.{0,350}?수도권·규제지역내소재주택에대한구입목적주택담보대출의최대한도.{0,200}?주택가격\(시가\)([\d.억원이하초과~]+)주담대최대한도([\d.억원]+)※/,
    "주택 시가별 한도",
  );
  const [original, regulated] = one(
    body,
    /규제지역소재주택을담보로주택담보대출취급시강화된LTV규제비율적용\((\d+)%이내→(\d+)%이내\)/,
    "규제지역 LTV",
  );
  const [firstBase, firstMetro] = one(
    body,
    /수도권·규제지역소재주택에대해생애최초주택담보대출을취급시강화된LTV규제비율적용\((\d+)%이내→(\d+)%이내\)/,
    "생애최초 적용 LTV",
  );
  const [months] = one(
    body,
    /수도권·규제지역내소재의주택을구입한차주에대해주택담보대출실행일로부터(\d+)개월이내전입의무부여/,
    "전입의무",
  );
  ensure(+months >= 1 && +months <= 60, "전입 기한 범위 확인 필요");
  const eligibility = firstEligibility(body);
  const landPermit = body.match(
    /토지거래허가대상주택매입을위해주택담보대출을실행하는경우에는전입의무미적용\('([\d.]+)일이후대출신청분부터적용\)/,
  );
  ensure(
    Boolean(landPermit) || !body.includes("전입의무미적용"),
    "전입의무 예외 변경",
  );
  return {
    original: ratio(original),
    regulated: ratio(regulated),
    firstBase: ratio(firstBase),
    firstMetro: ratio(firstMetro),
    bands: parseBands(labels, values),
    first: {
      moveInMonths: +months,
      ...eligibility,
      landPermit: landPermit ? calendar(landPermit[1]) <= today : false,
    },
  };
}

function currentRevision(html, name, today) {
  const page = parse(html);
  const dates = compact(content(page)).matchAll(
    new RegExp(name + "\\[시행(\\d{4}\\.\\d{1,2}\\.\\d{1,2})\\.\\]", "g"),
  );
  const stamps = [...new Set(Array.from(dates, (m) => m[1]))];
  ensure(stamps.length === 1, name + " 시행일 확인 필요");
  const [stamp] = stamps;
  const seq = find(page, "input")
    .filter((n) => attr(n, "id") === "admRulSeq")
    .map((n) => attr(n, "value"));
  ensure(
    seq.length === 1 && /^\d{13}$/.test(seq[0]) && calendar(stamp) <= today,
    name + " 현행본 확인 필요",
  );
  return { revision: Number(seq[0]), from: calendar(stamp) };
}

function attachment(html, annex) {
  const matches = find(parse(html), "a").filter((node) =>
    new RegExp(
      "^\\[별표" + annex + "\\]주택관련담보대출등에대한(?:리스크|위험)관리기준",
    ).test(compact(content(node))),
  );
  ensure(matches.length === 1, "주택담보대출 별표 누락 또는 중복");
  const links = find(matches[0].parentNode, "a").filter((node) =>
    find(node, "img").some((img) => attr(img, "alt") === "PDF파일 다운로드"),
  );
  const file = attr(links[0] ?? {}, "href").match(
    /^flDownload\.do\?flSeq=(\d{6,12})&/,
  );
  ensure(links.length === 1 && file, "감독규정 PDF 링크 확인 필요");
  return Number(file[1]);
}

export function guidanceIds(data) {
  const { data: items, recordsFiltered } = JSON.parse(data);
  ensure(
    Array.isArray(items) && items.length === Number(recordsFiltered),
    "행정지도 조회 결과 누락",
  );
  const ids = items
    .filter(
      (item) =>
        item.addFild4 === "시행중" && compact(item.title).includes(title),
    )
    .map((item) => item.postNo);
  ensure(
    ids.length &&
      ids.length <= 5 &&
      ids.every((id) => Number.isSafeInteger(id) && id > 0),
    "시행 중인 주담대 행정지도 확인 필요",
  );
  return ids;
}

export function guidanceDetail(html, id) {
  const root = parse(html);
  const text = compact(content(root));
  const fields = find(root, "table").flatMap((t) => rows(t));
  ensure(
    text.includes(title) &&
      fields.some((row) => row[0] === "시행여부" && row[1] === "시행중"),
    "금융위 행정지도 시행 상태 확인 필요",
  );
  const [a, b] = one(
    text,
    /\[유효기간\][‘’']?(\d{2,4}\.\d{1,2}\.\d{1,2})\.?일?부터[‘’']?(\d{2,4}\.\d{1,2}\.\d{1,2})\.?일?까지/,
    "행정지도 유효기간",
  );
  const files = find(root, "a")
    .map((a) => attr(a, "href"))
    .filter(
      (h) =>
        h.startsWith("/fsc_new/file/displayFile.do?") && h.endsWith(".pdf"),
    );
  ensure(files.length === 1, "행정지도 PDF 누락 또는 중복");
  const url = new URL(files[0], agency);
  const args = url.searchParams;
  ensure(
    url.origin === agency &&
      url.pathname === "/fsc_new/file/displayFile.do" &&
      args.size === 3 &&
      /^\/\d{4}\/\d\d\/\d\d$/.test(args.get("filePath")) &&
      /^[a-f0-9]{32}\.pdf$/i.test(args.get("sysFileName")) &&
      /^[\d가-힣a-zA-Z_. ()-]+\.pdf$/.test(args.get("orgFileName")) &&
      compact(args.get("orgFileName")).includes(title),
    "행정지도 첨부파일 확인 필요",
  );
  const from = calendar(a),
    through = calendar(b);
  ensure(from <= through, "행정지도 유효기간 오류");
  return { id, from, through, url: url.href };
}

async function pdfText(get, url) {
  const data = await get(url, { pdf: true });
  const { text } = await extractText(data);
  ensure(text.length > 0 && text.length < 150, "PDF 분량 확인 필요");
  return text.join("");
}

async function readGuidance(get, today) {
  const list = await get(registry, {
    form: {
      draw: 1,
      start: 0,
      length: 50,
      muNo: 145,
      searchKeyword: "주택담보대출",
      searchCondition: "title",
      searchAddFild4: "시행중",
    },
  });
  const notices = [];
  for (const id of guidanceIds(list)) {
    const notice = guidanceDetail(await get(guidancePage(id)), id);
    if (notice.from <= today && today <= notice.through) notices.push(notice);
  }
  ensure(notices.length === 1, "금융위 행정지도 적용기간 중복 또는 만료");
  const { url, ...source } = notices[0];
  return { source, values: parseGuidance(await pdfText(get, url), today) };
}

async function readSupervisor(get, supervisor, today) {
  const { name, annex } = supervisor;
  try {
    const edition = currentRevision(
      await get(law + "/행정규칙/" + name),
      name,
      today,
    );
    const body = await get(
      law +
        "/LSW/admRulLsInfoR.do?admRulSeq=" +
        edition.revision +
        "&chrClsCd=010201",
    );
    const file = attachment(body, annex);
    return {
      source: { ...edition, file },
      values: parseAnnex(await pdfText(get, lawPdf(file)), annex),
    };
  } catch (error) {
    throw new Error(name + " " + error.message);
  }
}

export function combineCredit(agencyRule, editions, previous) {
  const { source: guidance, values: guide } = agencyRule;
  const laws = editions.map((entry) => entry.source);
  ensure(
    laws.length === supervisors.length &&
      new Set(laws.map((v) => v.file)).size === laws.length,
    "감독규정 누락 또는 중복",
  );
  if (previous)
    ensure(
      guidance.from >= previous.guidance.from &&
        laws.every(
          (item, i) =>
            item.from >= previous.laws[i].from &&
            item.revision >= previous.laws[i].revision,
        ),
      "이전 감독규정 또는 행정지도로 회귀할 수 없음",
    );
  const [{ dsr: bank, ...base }, ...others] = editions.map(
    (entry) => entry.values,
  );
  const other = others[0].dsr;
  ensure(
    others.every(
      ({ dsr, ...values }) => dsr === other && isDeepStrictEqual(values, base),
    ),
    "업권별 적용 기준 차이 확인 필요",
  );
  ensure(
    [guide.original, guide.regulated].includes(base.ltv.regulated) &&
      [guide.firstBase, guide.firstMetro].includes(base.ltv.first),
    "감독규정과 행정지도의 LTV 기준 불일치",
  );
  return {
    guidance,
    laws,
    ltv: {
      ordinary: base.ltv.ordinary,
      regulated: guide.regulated,
      firstMetro: guide.firstMetro,
      firstLocal: base.ltv.first,
    },
    dti: base.dti,
    dsr: { bank, other },
    bands: guide.bands,
    first: { cap: base.firstCap, ...guide.first },
  };
}

export async function readCredit(get, today, previous) {
  // Keep requests to the law portal sequential.
  const [guide, editions] = await Promise.all([
    readGuidance(get, today),
    (async () => {
      const data = [];
      for (const item of supervisors)
        data.push(await readSupervisor(get, item, today));
      return data;
    })(),
  ]);
  return combineCredit(guide, editions, previous);
}
