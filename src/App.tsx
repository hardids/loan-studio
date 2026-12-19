import { Housing } from "./Housing";
import { HistoryPanel, historyRequested } from "./HistoryPanel";
import { homeExample, type Mortgage } from "./mortgage";
import { useEffect, useState, type ReactNode } from "react";
import {
  BookOpen,
  Calculator,
  CopyPlus,
  House,
  NotebookPen,
  Wallet,
  Coins,
} from "lucide-react";
import { Inputs, Field, DEFAULT_RANGE } from "./Inputs";
import { Comparison, Results, Heading, Summary } from "./Results";
import {
  budgetPrincipal,
  evaluate,
  won,
  initial,
  type Loan,
  LIMIT,
  MAX_MONTHS,
} from "./loan";
import "./style.css";
import "./history.css";

function Budget({ apply }: { apply: (s: Loan) => void }) {
  const [payment, setPayment] = useState(1000000),
    [rate, setRate] = useState(5),
    [months, setMonths] = useState(12);
  const principal = budgetPrincipal(payment, rate, months);
  const monthsOK =
    Number.isInteger(months) && months >= 1 && months <= MAX_MONTHS;
  const rateOK = Number.isFinite(rate) && rate >= 0 && rate <= 100;
  const budgetOK =
    Number.isInteger(payment) && payment >= 1 && payment <= LIMIT;
  return (
    <div className="workspace budget">
      <section className="panel controls">
        <Heading icon={Wallet}>월 예산 입력</Heading>
        <Field
          label="월 납입 예산"
          value={payment}
          unit="원"
          onChange={setPayment}
          error={
            budgetOK ? undefined : "1원~1조 원 사이의 정수를 입력해 주세요."
          }
        />
        <div className="pair">
          <Field
            label="연 금리"
            value={rate}
            unit="%"
            onChange={setRate}
            error={rateOK ? undefined : "0~100% 사이로 입력해 주세요."}
          />
          <Field
            label="전체 기간"
            value={months}
            unit="개월"
            onChange={setMonths}
            error={monthsOK ? undefined : "1~600개월의 정수를 입력해 주세요."}
          />
        </div>
      </section>
      <section className="summary">
        <div className="summaryTitle">
          <span>
            <Coins size={18} />월 예산 기준 대출금
          </span>
        </div>
        <div className="heroValue">{principal ? won(principal) : "—"}</div>
        <p>고정금리 · 거치 없음 · 원리금균등상환</p>
        <p>
          마지막 회차까지 월 예산 안에서 갚을 수 있는 원금입니다. 계산 범위는
          최대 1조 원입니다.
        </p>
        <button
          className="lightBtn"
          disabled={!principal}
          onClick={() => apply({ ...initial, amount: principal, rate, months })}
        >
          이 금액으로 상세 계산
        </button>
      </section>
    </div>
  );
}
export function App({ policyStatus }: { policyStatus?: ReactNode }) {
  const android = policyStatus !== undefined;
  const [page, setPage] = useState<"loan" | "budget" | "home">(
      historyRequested() ? "home" : "loan",
    ),
    [a, setA] = useState<Loan>({ ...initial }),
    [b, setB] = useState<Loan | null>(null),
    [active, setActive] = useState<"A" | "B">("A"),
    [help, setHelp] = useState(false);
  const [homes, setHomes] = useState<Record<"A" | "B", Mortgage>>({
    A: { ...homeExample },
    B: { ...homeExample },
  });
  const [ranges, setRanges] = useState({ A: DEFAULT_RANGE, B: DEFAULT_RANGE });
  const [historyRequest, setHistoryRequest] = useState(0);
  useEffect(() => {
    if (!android) return;
    window.scrollTo(0, 0);
    function back(event: Event) {
      const dialog = document.querySelector("dialog[open]");
      if (dialog)
        dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
      else if (help) setHelp(false);
      else if (page !== "loan") setPage("loan");
      else return;
      event.preventDefault();
    }
    window.addEventListener("android-back", back);
    return () => window.removeEventListener("android-back", back);
  }, [android, page, help]);
  useEffect(() => {
    function openHistory() {
      if (!historyRequested()) return;
      setPage("home");
      setHistoryRequest((n) => n + 1);
    }
    window.addEventListener("hashchange", openHistory);
    return () => window.removeEventListener("hashchange", openHistory);
  }, []);
  const current = active === "B" && b ? b : a;
  const ar = evaluate(a),
    br = b ? evaluate(b) : null;
  const result = active === "B" && br ? br : ar;
  function apply(s: Loan) {
    if (active === "B" && b) setB(s);
    else setA(s);
    setPage("loan");
  }
  return (
    <>
      <header>
        <div className="headerInner">
          <a
            className="brand"
            href="./"
            aria-label="상환노트 홈"
            onClick={
              android
                ? (event) => {
                    event.preventDefault();
                    setPage("loan");
                    setHelp(false);
                    window.scrollTo(0, 0);
                  }
                : undefined
            }
          >
            <img src="./mark.svg" width="34" height="34" alt="" />
            상환노트
          </a>
          <nav aria-label="계산기 선택">
            <button
              aria-current={page === "loan" ? "page" : undefined}
              onClick={() => setPage("loan")}
            >
              {android && <Calculator size={21} aria-hidden="true" />}
              대출 계산
            </button>
            <button
              aria-current={page === "budget" ? "page" : undefined}
              onClick={() => setPage("budget")}
            >
              {android && <Wallet size={21} aria-hidden="true" />}월 예산 역산
            </button>
            <button
              aria-current={page === "home" ? "page" : undefined}
              onClick={() => setPage("home")}
            >
              {android && <House size={21} aria-hidden="true" />}
              주택 매매
            </button>
          </nav>
          <button
            className="guide"
            aria-label="계산 기준"
            aria-expanded={help}
            onClick={() => setHelp(!help)}
          >
            <BookOpen size={16} />
            <span>계산 기준</span>
          </button>
        </div>
      </header>
      <main>
        <div className="intro">
          <div>
            <h1>
              {page === "loan"
                ? "대출 상환 계산기"
                : page === "home"
                  ? "주택 매매 한도"
                  : "월 예산 역산"}
            </h1>
            <p>
              {page === "loan"
                ? "대출 조건을 조정하고, 매달 낼 금액과 남은 원금을 확인하세요."
                : page === "home"
                  ? "집값과 소득을 입력하고, 지역별 대출한도와 필요한 자기자금을 확인하세요."
                  : "매달 낼 수 있는 금액으로 대출원금을 계산하세요."}
            </p>
          </div>
          {page !== "budget" && !b && (
            <button
              className="secondary"
              onClick={() => {
                setB(structuredClone(a));
                setHomes({ ...homes, B: { ...homes.A } });
                setRanges({ ...ranges, B: ranges.A });
                setActive("B");
              }}
            >
              <CopyPlus size={17} />
              비교안 추가
            </button>
          )}
        </div>
        {help && (
          <section className="panel help">
            <Heading icon={BookOpen}>계산 기준</Heading>
            <p>
              월 이율은 연 금리 ÷ 12로 계산하며 이자는 매회 가장 가까운 원으로
              반올림합니다. 원리금균등은 만기 안에 완납할 수 있는 최소 정수 월
              납입액을 적용하고 마지막 회차에 잔액을 정산합니다.
            </p>
            <p>
              같은 달에는 변경 금리 적용, 정기 납입, 중도상환과 수수료 반영
              순으로 처리합니다. 새 상환 일정은 다음 회차부터 적용됩니다.
            </p>
          </section>
        )}
        {page === "home" && policyStatus}
        {page === "home" && (
          <HistoryPanel
            key={historyRequest}
            home={homes[active]}
            plan={b ? active + "안" : "내 조건"}
          />
        )}
        {page !== "budget" && b && (
          <div className="caseTabs" aria-label="수정할 조건">
            {(["A", "B"] as const).map((k) => (
              <button
                key={k}
                aria-pressed={active === k}
                onClick={() => setActive(k)}
              >
                {k}안 수정
              </button>
            ))}
            {(page === "home" ||
              (ar.rows.length > 0 && br && br.rows.length > 0)) && (
              <a href={page === "home" ? "#home-compare" : "#compare-results"}>
                비교 결과 보기
              </a>
            )}
          </div>
        )}
        {page === "home" ? (
          <Housing
            homes={homes}
            active={active}
            comparing={!!b}
            update={(next) => setHomes({ ...homes, [active]: next })}
            apply={(first, second) => {
              setA(first);
              if (second) setB(second);
              setPage("loan");
              window.scrollTo(0, 0);
            }}
          />
        ) : page === "budget" ? (
          <Budget apply={apply} />
        ) : (
          <>
            <div className="workspace simulator">
              {result.rows.length > 0 ? (
                <Summary s={current} rows={result.rows} />
              ) : (
                <section className="panel emptyResult">
                  <Wallet size={24} />
                  <h2>
                    {result.errors.amount ?? "입력 조건을 확인해 주세요."}
                  </h2>
                </section>
              )}
              <section className="panel controls">
                <div className="panelHead">
                  <Heading icon={NotebookPen}>대출 조건</Heading>
                  <span className="meta">{b ? active + "안" : ""}</span>
                </div>
                <Inputs
                  key={active}
                  chosen={ranges[active]}
                  setChosen={(upper) =>
                    setRanges({ ...ranges, [active]: upper })
                  }
                  s={current}
                  update={active === "A" ? setA : setB}
                  errors={result.errors}
                />
              </section>
              <Results
                key={active}
                s={current}
                rows={result.rows}
                comparison={
                  b &&
                  br && <Comparison a={a} b={b} ar={ar.rows} br={br.rows} />
                }
              />
            </div>
          </>
        )}
      </main>
      <footer>
        <span>
          <img src="./mark.svg" width="21" height="21" alt="" />
          상환노트
        </span>
        <span>대출 상환 계산기</span>
      </footer>
    </>
  );
}
