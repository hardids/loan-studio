import { AddressSearch } from "./AddressSearch";
import { zoneChecked, zoneSource, zones } from "./address";
import { lastCheck } from "./policyRules";
import { House, Scale, Layers } from "lucide-react";
import { Field } from "./Inputs";
import { Heading } from "./Results";
import {
  CompareTable,
  category,
  numeric,
  optionalNumeric,
} from "./CompareTable";
import {
  areas,
  dtiLimit,
  mortgage,
  updateMortgage,
  type Mortgage,
} from "./mortgage";
import { StressRate } from "./StressRate";
import {
  rateTypes,
  rateDescription,
  stressPolicy,
  withinStressWindow,
  type RateType,
} from "./stress";
import { korean, won, type Loan } from "./loan";

export function Housing({
  homes,
  active,
  comparing,
  update,
  apply,
}: {
  homes: Record<"A" | "B", Mortgage>;
  active: "A" | "B";
  comparing: boolean;
  update: (next: Mortgage) => void;
  apply: (a: Loan, b?: Loan) => void;
}) {
  const s = homes[active],
    set = (patch: Partial<Mortgage>) => update(updateMortgage(s, patch));
  const a = mortgage(homes.A),
    b = comparing ? mortgage(homes.B) : null;
  const { errors, result: r } = active === "B" && b ? b : a;
  const canApply = !!a.result?.amount && (!comparing || !!b?.result?.amount);
  const dti = dtiLimit(s);
  const moneyField = (
    key:
      | "price"
      | "income"
      | "mortgageDebt"
      | "otherDebt"
      | "otherInterest"
      | "appraisal",
    label: string,
  ) => (
    <Field
      label={label}
      unit="만원"
      value={(s[key] ?? NaN) / 10000}
      onChange={(v) => {
        const amount = Math.round(v * 10000);
        set(
          key === "otherDebt" && amount === 0
            ? { otherDebt: 0, otherInterest: null }
            : { [key]: amount },
        );
      }}
      error={errors[key]}
    />
  );
  const ar = a.result,
    br = b?.result;
  return (
    <div className="housingLayout">
      <section className="panel homeForm" id="home-inputs">
        <Heading icon={House}>
          매매 조건{comparing ? " · " + active + "안" : ""}
        </Heading>
        <p className="homeHint">무주택 세대의 일반 주담대 · 원리금균등상환</p>
        <div className="pair">
          {moneyField("price", "주택 매매가")}
          <label className="field">
            주택 유형
            <select
              value={s.apartment ? "apartment" : "other"}
              onChange={(e) =>
                set({ apartment: e.target.value === "apartment" })
              }
            >
              <option value="apartment">아파트</option>
              <option value="other">기타 주택</option>
            </select>
          </label>
        </div>
        <small className="krAmount">{korean(s.price)}</small>
        <label className="check">
          <input
            type="checkbox"
            checked={s.appraisal !== null}
            onChange={(e) =>
              set({ appraisal: e.target.checked ? s.price : null })
            }
          />
          은행 담보평가액을 따로 입력
        </label>
        {s.appraisal !== null &&
          moneyField("appraisal", "은행 담보평가액 (시가)")}
        <AddressSearch key={active} home={s} change={set} />
        <label className="check">
          <input
            type="checkbox"
            checked={s.first}
            onChange={(e) => set({ first: e.target.checked })}
          />
          생애최초 주택구입 우대 적용
        </label>
        <small>
          세대 구성원의 주택 보유 이력이 기준입니다. 미성년 때 주택 지분을
          상속받은 경우 등은 금융사 심사를 통해 예외를 인정받을 수 있습니다.
        </small>
        {s.first &&
          (!s.address || s.address.resolved) &&
          s.area !== "local" && (
            <div className="purchaseRules">
              <b>생애최초 우대와 함께 적용되는 조건</b>
              <p>
                LTV 상한은 70%입니다. 주택 시가 15억 원 이하는 최대 6억 원, 15억
                초과~25억 원 이하는 4억 원, 25억 원 초과는 2억 원입니다.
                {dti !== null && " 생애최초 우대 DTI는 60%입니다."}
              </p>
              <p>
                만기 최대 30년 · 대출 실행 후 6개월 이내 전입이 원칙입니다. 기존
                임대차 등 유예 요건은 금융사에 확인하세요.
              </p>
              <a
                href="https://www.fsc.go.kr/po020201/85466"
                target="_blank"
                rel="noreferrer"
              >
                금융위 적용 기준
              </a>
            </div>
          )}
        {moneyField("income", "인정 연소득")}
        <fieldset className="debtFields">
          <legend>기존 대출</legend>
          <div className="pair">
            {moneyField("mortgageDebt", "주담대 연간 원리금")}
            {moneyField("otherDebt", "기타 대출 연간 원리금")}
          </div>
          {s.otherDebt > 0 && dti !== null && (
            <div className="interestField">
              {moneyField("otherInterest", "기타 대출 중 연간 이자")}
            </div>
          )}
          <small>
            {dti === null
              ? "DSR은 기존 주담대와 기타 대출의 원리금을 합산합니다."
              : "주담대는 원리금 전액을 반영합니다. 기타 대출은 DSR에 원리금, DTI에 이자만 반영합니다."}
          </small>
        </fieldset>
        <div className="pair">
          <Field
            label="약정 연 금리"
            unit="%"
            value={s.rate}
            onChange={(rate) => set({ rate })}
            error={errors.rate}
          />
          <Field
            label="상환 기간"
            unit="년"
            value={s.years}
            onChange={(years) => set({ years })}
            error={errors.years}
          />
        </div>
        <div className="pair productFields">
          <label className="field">
            금융권
            <select
              value={s.sector}
              onChange={(e) =>
                set({ sector: e.target.value as Mortgage["sector"] })
              }
            >
              <option value="bank">은행권 · DSR 40%</option>
              <option value="other">제2금융권 · DSR 50%</option>
            </select>
          </label>
          <label className="field">
            금리 유형
            <select
              value={s.rateType}
              onChange={(e) => set({ rateType: e.target.value as RateType })}
            >
              {Object.entries(rateTypes).map(([type, label]) => (
                <option key={type} value={type}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <StressRate s={s} set={set} errors={errors} />
        <a className="homeJump" href="#home-limit">
          <span>{r ? "예상 한도" : "입력 확인"}</span>
          <b>{r ? korean(r.amount) : "확인할 항목 보기"} ↑</b>
        </a>
      </section>
      <div className="homeOutput">
        {r ? (
          <>
            <section className="summary homeSummary" id="home-limit">
              <div className="summaryTitle">
                <span>
                  <House size={17} />
                  예상 주택구입 대출한도
                </span>
                {comparing && <span className="pill">{active}안</span>}
              </div>
              <div className="heroValue">{korean(r.amount)}</div>
              <p>
                {r.limits
                  .filter((l) => l.amount === r.amount)
                  .map((l) => l.label)
                  .join(" · ")}
                에서 한도가 결정됩니다.
              </p>
              {s.rateType !== "fixed" && (
                <p className="stressImpact">
                  {r.pricing.manual ? "직접 입력" : "스트레스 DSR"} +{r.stress}
                  %p · 심사 연 {r.assessedRate}%
                  {r.stress > 0 && (
                    <>
                      <br />
                      {r.stressReduction > 0
                        ? `가산 전보다 최종 한도 ${korean(r.stressReduction)} 감소`
                        : "금리를 가산해도 최종 한도는 같습니다."}
                    </>
                  )}
                  {!r.pricing.manual && !withinStressWindow() && (
                    <>
                      <br />
                      {stressPolicy.label} 기준 추정 · 최신 공시 확인 필요
                    </>
                  )}
                </p>
              )}
              <dl className="summaryStats">
                <div>
                  <dt>필요 자기자금</dt>
                  <dd>{korean(r.cash)}</dd>
                </div>
                <div>
                  <dt>약정금리 월 납입액</dt>
                  <dd>{won(r.monthly)}</dd>
                </div>
              </dl>
            </section>
            <section className="panel limitDetails">
              <Heading icon={Scale}>무엇이 한도를 결정하나요?</Heading>
              <dl>
                {r.limits.map((l) => (
                  <div key={l.label}>
                    <dt>
                      {l.label}
                      {l.amount === r.amount && <small>한도 결정</small>}
                    </dt>
                    <dd>{korean(l.amount)}</dd>
                  </div>
                ))}
              </dl>
              <table className="ratioTable">
                <caption>예상 한도 기준 적용 비율</caption>
                <thead>
                  <tr>
                    <th scope="col">항목</th>
                    <th scope="col">기준</th>
                    <th scope="col">예상 비율</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">LTV</th>
                    <td>{r.ltv}%</td>
                    <td>
                      {((r.amount / (s.appraisal ?? s.price)) * 100).toFixed(1)}
                      %
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">DSR</th>
                    <td>{r.dsr}%</td>
                    <td>{r.usedDsr.toFixed(1)}%</td>
                  </tr>
                  <tr>
                    <th scope="row">DTI</th>
                    <td>{r.dti === null ? "미적용" : r.dti + "%"}</td>
                    <td>
                      {r.usedDti === null ? "—" : r.usedDti.toFixed(1) + "%"}
                    </td>
                  </tr>
                </tbody>
              </table>
              <p>
                {s.sector === "bank" ? "은행권" : "제2금융권"} DSR 심사금리 연{" "}
                {r.assessedRate}% 기준으로 월 <b>{won(r.monthlyBudget)}</b>까지
                상환할 수 있습니다.{" "}
                {r.dtiBudget === null ? (
                  "선택한 지역과 주택 유형에는 DTI 상한을 적용하지 않습니다."
                ) : (
                  <>
                    DTI는 약정금리 연 {s.rate}% 기준으로 월{" "}
                    <b>{won(r.dtiBudget)}</b>까지 가능합니다.
                  </>
                )}
              </p>
              <button
                className="homeAction"
                disabled={!canApply}
                onClick={() => {
                  if (ar && canApply) apply(ar.loan, br?.loan);
                }}
              >
                {comparing ? "두 한도로 A/B 상환 비교" : "이 한도로 상환 계산"}
              </button>
              {!canApply && (
                <small>
                  상환 계산으로 이동하려면 각 안의 예상 한도가 0원보다 커야
                  합니다.
                </small>
              )}
            </section>
          </>
        ) : (
          <section className="panel emptyResult" id="home-limit">
            <Scale />
            <h2>입력 조건을 확인해 주세요.</h2>
            <p>{Object.values(errors)[0]}</p>
          </section>
        )}
        <details className="panel homeSources">
          <summary>계산 범위와 공식 근거</summary>
          <p>
            {zoneChecked}에 확인한 국토부 지정 목록과 대조합니다. 지정·해제 후
            경과규정은 계약일·신청일에 따라 달라질 수 있습니다.
          </p>
          <p>
            투기과열지구 ·{" "}
            {zones.hot
              .map((area) => (area.includes(" ") ? area : area + " 전역"))
              .join(", ") || "없음"}
            {zones.regulated.length > 0 && (
              <>
                <br />
                조정대상지역 · {zones.regulated.join(", ")}
              </>
            )}
          </p>
          <p>
            매매가를 담보 시가로 가정하며 은행 평가액을 별도로 입력할 수
            있습니다. 자기자금은 매매가에서 대출한도를 뺀 금액으로
            취득세·중개보수는 별도입니다.
          </p>
          <p>
            DTI는 신규·기존 주담대의 연간 원리금과 기타 대출의 연간 이자를
            합산해 인정 연소득으로 나눕니다. 투기과열지구는 40%, 그 외
            조정대상지역 아파트는 50%, 수도권 비규제지역 아파트는 60%를
            적용합니다. 아파트에는 주상복합아파트도 포함됩니다. DTI 적용 대상 중
            생애최초 우대를 선택하면 60%로 계산합니다.
          </p>
          <p>
            DSR은 모든 대출의 연간 원리금을 인정 연소득으로 나눕니다. 스트레스
            금리는 신규 주담대의 DSR 심사에만 더합니다. DTI와 월 납입액은
            약정금리를 사용합니다. 기존 대출은 금융사 심사 기준 연간 금액을
            입력하세요.
          </p>
          <p>
            {stressPolicy.label} 일반 주담대 기준으로 수도권·규제지역은{" "}
            {stressPolicy.capital.stage}단계, 지방 비규제지역은{" "}
            {stressPolicy.local.stage}단계입니다. 변동형은 해당 지역 가산폭의
            100%를 적용합니다. 혼합형과 주기형은 고정 기간 또는 변경 주기가 5년
            미만이면 100%, 5년 이상이면 전체 만기 대비 30%·50%·70% 구간에 따라
            가산폭이 줄어듭니다. 만기까지 고정되면 가산하지 않습니다.
          </p>
          <p>
            은행연합회 {stressPolicy.published.replaceAll("-", ".")} 공시를{" "}
            {lastCheck(stressPolicy.checkedAt)}에 확인했습니다. 적용 기간은{" "}
            {stressPolicy.from} ~ {stressPolicy.through}입니다. 공시표에 맞춰
            가산금리는 소수 둘째 자리까지 반올림합니다. 공시가 바뀌거나 금융사
            산정값이 다르면 ‘금융사 확인값 사용’에서 최종 가산금리를 직접 적용할
            수 있습니다.
          </p>
          <p>
            DSR·DTI의 소액대출 등 예외는 자동으로 적용하지 않습니다.
            방공제·선순위채권, 정책대출, 서민·실수요자 별도 우대,
            유주택자·경과규정과 은행별 심사에 따라 실제 한도가 달라질 수
            있습니다.
          </p>
          <div className="sourceLinks">
            <a href={stressPolicy.source} target="_blank" rel="noreferrer">
              은행연합회 · 스트레스 금리 공시 및 실제 적용표
            </a>
            <a href={stressPolicy.fscSource} target="_blank" rel="noreferrer">
              금융위 · 스트레스 DSR 지역별·금리 유형별 적용 비율 (표 1·2)
            </a>
            <a
              href="https://www.korea.kr/multi/visualNewsView.do?newsId=148970085"
              target="_blank"
              rel="noreferrer"
            >
              금융위 · 2026년 생애최초 예외 인정
            </a>
            <a href={zoneSource} target="_blank" rel="noreferrer">
              국토부 · 전체 지정 지역 목록
            </a>
            <a
              href="https://www.molit.go.kr/USR/NEWS/m_71/dtl.jsp?id=95092167"
              target="_blank"
              rel="noreferrer"
            >
              국토부 · 2026년 7월 추가 지정
            </a>
            <a
              href="https://www.fsc.go.kr/po020201/87058"
              target="_blank"
              rel="noreferrer"
            >
              금융위 · 전입의무와 유예 요건
            </a>
            <a
              href="https://www.fsc.go.kr/no010101/78134"
              target="_blank"
              rel="noreferrer"
            >
              금융위 · 생애최초 우대 상한
            </a>
            <a
              href="https://www.fsc.go.kr/po020201/85466"
              target="_blank"
              rel="noreferrer"
            >
              금융위 · 지역별 LTV·DSR·DTI 및 가격 상한
            </a>
            <a
              href="https://www.law.go.kr/LSW/flDownload.do?flSeq=169824033#page=6"
              target="_blank"
              rel="noreferrer"
            >
              은행업감독규정 별표 6 · DTI 적용 대상 및 예외
            </a>
            <a
              href="https://www.law.go.kr/LSW/flDownload.do?bylClsCd=200201&flSeq=168885429#page=8"
              target="_blank"
              rel="noreferrer"
            >
              국가법령정보센터 · DTI 산정 방식
            </a>
            <a
              href="https://www.fsc.go.kr/no010101/84824"
              target="_blank"
              rel="noreferrer"
            >
              금융위 · 생애최초·만기 기준
            </a>
            <a
              href="https://www.fsc.go.kr/no010101/87222"
              target="_blank"
              rel="noreferrer"
            >
              금융위 · 규제지역 지정 안내
            </a>
          </div>
        </details>
      </div>
      {comparing && (
        <section
          id="home-compare"
          className="panel compare homeCompare"
          tabIndex={-1}
        >
          <Heading icon={Layers}>주택 매매 조건 비교</Heading>
          {ar && br ? (
            <CompareTable
              rows={[
                numeric("매매가", homes.A.price, homes.B.price),
                numeric(
                  "담보평가액",
                  homes.A.appraisal ?? homes.A.price,
                  homes.B.appraisal ?? homes.B.price,
                ),
                ...(homes.A.address || homes.B.address
                  ? [
                      category(
                        "검색 주소",
                        homes.A.address?.label ?? "미검색",
                        homes.B.address?.label ?? "미검색",
                      ),
                    ]
                  : []),
                category("소재 지역", areas[homes.A.area], areas[homes.B.area]),
                category(
                  "주택 유형",
                  homes.A.apartment ? "아파트" : "기타 주택",
                  homes.B.apartment ? "아파트" : "기타 주택",
                ),
                category(
                  "생애최초 우대",
                  homes.A.first ? "적용" : "미적용",
                  homes.B.first ? "적용" : "미적용",
                ),
                numeric("DSR 기준 비율", ar.dsr, br.dsr, "%", "%p"),
                optionalNumeric("DTI 기준 비율", ar.dti, br.dti, "%", "%p"),
                numeric("적용 LTV", ar.ltv, br.ltv, "%", "%p"),
                numeric("인정 연소득", homes.A.income, homes.B.income),
                numeric("기존 연간 원리금 (DSR)", ar.dsrDebt, br.dsrDebt),
                optionalNumeric(
                  "기존 연간 부담액 (DTI)",
                  ar.dtiDebt,
                  br.dtiDebt,
                ),
                numeric("상환 기간", homes.A.years, homes.B.years, "년"),
                category(
                  "금리 유형",
                  rateDescription(homes.A),
                  rateDescription(homes.B),
                ),
                numeric("약정 연 금리", homes.A.rate, homes.B.rate, "%", "%p"),
                category(
                  "스트레스 DSR 적용",
                  ar.pricing.manual ? "직접 입력" : "자동",
                  br.pricing.manual ? "직접 입력" : "자동",
                ),
                numeric("스트레스 가산금리", ar.stress, br.stress, "%p"),
                numeric(
                  "DSR 심사금리",
                  ar.assessedRate,
                  br.assessedRate,
                  "%",
                  "%p",
                ),
                numeric(
                  "예상 DSR",
                  Number(ar.usedDsr.toFixed(1)),
                  Number(br.usedDsr.toFixed(1)),
                  "%",
                  "%p",
                ),
                optionalNumeric(
                  "예상 DTI",
                  ar.usedDti === null ? null : Number(ar.usedDti.toFixed(1)),
                  br.usedDti === null ? null : Number(br.usedDti.toFixed(1)),
                  "%",
                  "%p",
                ),
                numeric("LTV 기준 한도", ar.ltvMax, br.ltvMax),
                numeric("DSR 기준 한도", ar.dsrMax, br.dsrMax),
                numeric(
                  "가산 전 대비 최종 한도 감소액",
                  ar.stressReduction,
                  br.stressReduction,
                ),
                optionalNumeric("DTI 기준 한도", ar.dtiMax, br.dtiMax),
                optionalNumeric(
                  "금액 상한",
                  ar.propertyCap,
                  br.propertyCap,
                  "원",
                  "원",
                  "별도 상한 없음",
                ),
                numeric("최종 예상 한도", ar.amount, br.amount),
                numeric("필요 자기자금", ar.cash, br.cash),
                numeric("월 납입액", ar.monthly, br.monthly),
              ]}
            />
          ) : (
            <p>A안과 B안의 입력 조건을 확인해 주세요.</p>
          )}
        </section>
      )}
    </div>
  );
}
