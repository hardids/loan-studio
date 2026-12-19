import { useState } from "react";
import { ChevronDown, History } from "lucide-react";
import policy from "./policy.json" with { type: "json" };
import type { Mortgage } from "./mortgage";
import {
  compareRules,
  numericChange,
  type Change,
  type Revision,
} from "./policyHistory";
import { limitChange } from "./historyImpact";
import { bankSource, fscSource, lastCheck, zoneSource } from "./policyRules";
import { guidancePage, lawPdf, supervisors } from "./creditSources";

const history: Revision[] = policy.history.entries;
const recorded = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const stamp = (date: string) =>
  lastCheck(date) + " " + recorded.format(new Date(date));

// These are selected, sourced changes only. They are never used as full loan rules.
const examples = [
  {
    date: "2026.07.01",
    title: "경기 3개 지역 추가 지정",
    note: "화성시 동탄구, 용인시 기흥구, 구리시의 일반 무주택자 주택담보대출 기준입니다. 생애최초 등 우대 대상은 별도입니다.",
    url: fscSource(87222),
    rows: [
      {
        group: "규제지역",
        label: "경기 3개 지역",
        before: "비규제지역",
        after: "투기과열지구",
        delta: "신규 지정",
      },
      numericChange("LTV", "추가 지정 지역 · 일반", 70, 40, "%"),
    ],
  },
  {
    date: "2025.10.16",
    title: "주택 시가별 한도 차등 적용",
    note: "수도권·규제지역의 주택구입 목적 주담대 기준입니다. 시가 15억 원 이하의 상한은 6억 원으로 유지됐습니다.",
    url: "https://www.fsc.go.kr/po020201/85466",
    rows: [
      numericChange(
        "시가별 한도",
        "15억 원 초과 ~ 25억 원 이하",
        6e8,
        4e8,
        "원",
      ),
      numericChange("시가별 한도", "25억 원 초과", 6e8, 2e8, "원"),
    ],
  },
];

function Sources({ entry, rows }: { entry: Revision; rows: Change[] }) {
  const { stress, credit } = entry.after;
  const groups = rows.map((row) => row.group);
  return (
    <div className="historyLinks">
      {groups.includes("규제지역") && (
        <a href={zoneSource} target="_blank" rel="noreferrer">
          국토부 지정 현황
        </a>
      )}
      {groups.some((name) => name.startsWith("스트레스")) && (
        <>
          <a href={fscSource(stress.fscId)} target="_blank" rel="noreferrer">
            금융위 스트레스 DSR
          </a>
          <a href={bankSource} target="_blank" rel="noreferrer">
            은행연합회 공시
          </a>
        </>
      )}
      {groups.some(
        (name) => name !== "규제지역" && !name.startsWith("스트레스"),
      ) && (
        <>
          <a
            href={guidancePage(credit.guidance.id)}
            target="_blank"
            rel="noreferrer"
          >
            금융위 행정지도
          </a>
          {credit.laws.map((law, i) => (
            <a
              key={law.file}
              href={lawPdf(law.file)}
              target="_blank"
              rel="noreferrer"
            >
              {supervisors[i].name}
            </a>
          ))}
        </>
      )}
    </div>
  );
}

function Impact({
  entry,
  home,
  plan,
}: {
  entry: Revision;
  home: Mortgage;
  plan: string;
}) {
  const effect = limitChange(home, entry);
  return (
    <section className="historyImpact" aria-label="내 예상 한도 변화">
      <div>
        <strong>{plan} 예상 한도</strong>
        <small>
          {home.address
            ? "검색한 주소를 당시 지정 목록과 대조합니다."
            : "현재 선택한 지역 유형을 양쪽에 적용합니다."}
          {home.stressOverride !== null && " 금융사 확인값은 유지합니다."}
        </small>
      </div>
      {effect ? (
        <div className="historyQuote">
          <span>
            {effect.before} → {effect.after}
          </span>
          <b className={effect.direction}>
            {effect.delta === "동일" ? "변동 없음" : effect.delta}
          </b>
        </div>
      ) : (
        <span>입력값이나 주소를 두 기준에 모두 적용할 수 없습니다.</span>
      )}
    </section>
  );
}

function HistoryBody({ home, plan }: { home: Mortgage; plan: string }) {
  const [index, setIndex] = useState(0);
  const entry = history[index];
  const example = examples[index - history.length];
  const changes: Change[] = entry
    ? compareRules(entry.before, entry.after)
    : example.rows;
  return (
    <div className="historyBody">
      <div className="historyChoice">
        <label>
          변경 내역 선택
          <select
            value={index}
            onChange={(e) => setIndex(Number(e.currentTarget.value))}
          >
            {history.length > 0 && (
              <optgroup label="자동 갱신 이력 · 한국 시간">
                {history.map((revision, i) => (
                  <option key={revision.at} value={i}>
                    {stamp(revision.at)} 확인 ·{" "}
                    {i === 0
                      ? "최근 변경"
                      : String(history.length - i) + "번째 변경"}
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="금융위 발표 사례">
              {examples.map((item, i) => (
                <option key={item.date} value={history.length + i}>
                  {item.date} · {item.title}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        <p>
          {lastCheck(policy.history.since)}부터 실제 기준이 달라진 경우만
          기록합니다.{" "}
          {entry
            ? "표시 시각은 계산기가 변경을 확인한 한국 시간입니다."
            : "선택한 사례는 자동 기록을 시작하기 전의 금융위 발표입니다."}
        </p>
      </div>
      <div aria-live="polite">
        {entry ? (
          <Impact entry={entry} home={home} plan={plan} />
        ) : (
          <p className="historyNote">{example.note}</p>
        )}
        <table className="historyTable">
          <caption>
            {entry ? "직전 기준 대비 변경된 항목" : "금융위 발표 사례"} ·{" "}
            {changes.length}건
          </caption>
          <thead>
            <tr>
              <th scope="col">항목</th>
              <th scope="col">변경 전</th>
              <th scope="col">변경 후</th>
              <th scope="col">차이</th>
            </tr>
          </thead>
          <tbody>
            {changes.map((row) => (
              <tr key={row.group + "-" + row.label}>
                <th scope="row">
                  <small>{row.group}</small>
                  {row.label}
                </th>
                <td data-label="변경 전">{row.before}</td>
                <td data-label="변경 후">{row.after}</td>
                <td data-label="차이" className={row.direction}>
                  {row.delta}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {changes.some((r) => r.group.startsWith("스트레스")) && (
        <p>
          혼합형·주기형의 구간은 고정 기간 또는 변경 주기가 5년 이상일 때 전체
          만기에서 차지하는 비율입니다.
        </p>
      )}
      {entry ? (
        <Sources entry={entry} rows={changes} />
      ) : (
        <div className="historyLinks">
          <a href={example.url} target="_blank" rel="noreferrer">
            금융위 발표 원문
          </a>
        </div>
      )}
    </div>
  );
}

export function HistoryPanel({ home, plan }: { home: Mortgage; plan: string }) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="policyHistory"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>
        <History size={18} aria-hidden="true" />
        <strong>규제 변경 이력</strong>
        <span>
          {history.length
            ? "최근 변경 " +
              lastCheck(history[0].at) +
              " · " +
              history.length +
              "회"
            : "자동 기록 0건 · 과거 사례 " + examples.length + "건"}
        </span>
        <ChevronDown size={17} aria-hidden="true" />
      </summary>
      {open && <HistoryBody home={home} plan={plan} />}
    </details>
  );
}
