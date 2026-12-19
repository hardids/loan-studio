import { credit, needsCreditCheck, purchaseLimits, dtiLimit } from "./credit";
import { guidancePage, lawPdf, supervisors } from "./creditSources";
import { korean } from "./loan";
import type { Mortgage } from "./mortgage";
import { lastCheck } from "./policyRules";

const { guidance, laws, ltv, dsr, first, bands } = credit;
const source = guidancePage(guidance.id);

export function CreditStatus() {
  return (
    <div className="creditStatus">
      <a href={source} target="_blank" rel="noreferrer">
        주택대출 기준 · {lastCheck(credit.checkedAt)} 확인
      </a>
      {needsCreditCheck() && (
        <p role="status">
          이전 기준으로 추정한 한도입니다. 최신 비율과 우대 조건을 금융사에
          확인하세요.
        </p>
      )}
    </div>
  );
}

export function FirstPurchase({ s }: { s: Mortgage }) {
  const selected = purchaseLimits(s);
  const dti = dtiLimit(s);
  const hasPrice =
    Number.isFinite(s.appraisal ?? s.price) && (s.appraisal ?? s.price) > 0;
  return (
    <>
      <small>
        세대 구성원 모두의 주택 소유 이력을 확인합니다.
        {first.rights && " 분양권과 재건축·재개발 지분도 포함됩니다."}
      </small>
      {s.first && (!s.address || s.address.resolved) && (
        <div className="purchaseRules">
          <b>
            생애최초 우대 · LTV {selected.ltv}%
            {dti !== null && " · DTI " + dti + "%"}
          </b>
          {(hasPrice || s.area === "local") &&
            selected.propertyCap !== null && (
              <p>
                {selected.capLabel}은 {korean(selected.propertyCap)}입니다.
                소득과 기존 대출에 따라 실제 한도는 줄어들 수 있습니다.
              </p>
            )}
          {s.area !== "local" && (
            <p>
              대출 실행 후 {first.moveInMonths}개월 이내 전입이 원칙입니다.{" "}
              {first.landPermit &&
                "토지거래허가 대상 주택은 대출 전입의무 예외가 적용되며 허가에 따른 실거주 의무는 별도입니다. "}
              기존 임대차가 있다면 유예 요건을 확인하세요.
            </p>
          )}
          {first.review && (
            <p>
              {first.inherited ? "미성년 당시 주택 지분 상속 등 " : ""}불가피한
              사유는 금융회사 여신심사위원회 심사를 거쳐 예외를 인정받을 수
              있습니다.
            </p>
          )}
          {first.youth && (
            <p>
              청년미래보금자리론으로 구입한 주택의 소유 이력은 예외 인정 여부를
              금융사에 확인하세요.
            </p>
          )}
          <a href={source} target="_blank" rel="noreferrer">
            금융위 적용 기준
          </a>
        </div>
      )}
    </>
  );
}

export function CreditDetails() {
  return (
    <>
      <p>
        주택구입 대출 기준은 {lastCheck(credit.checkedAt)}에 확인했습니다.
        금융위 행정지도 유효기간은 {guidance.from} ~ {guidance.through}입니다.
      </p>
      <p>
        일반 LTV는 규제지역 {ltv.regulated}%, 비규제지역 {ltv.ordinary}%입니다.
        생애최초 LTV는 수도권·규제지역 {ltv.firstMetro}%, 지방 비규제지역{" "}
        {ltv.firstLocal}%입니다. 생애최초 우대 상한 {korean(first.cap)}과 시가별
        한도가 함께 적용되면 더 낮은 금액을 사용합니다.
      </p>
      <table className="creditBands">
        <caption>수도권·규제지역 주택구입 대출한도</caption>
        <thead>
          <tr>
            <th scope="col">담보주택 시가</th>
            <th scope="col">상한</th>
          </tr>
        </thead>
        <tbody>
          {bands.map(({ through, amount }, i) => {
            const lower = i > 0 ? bands[i - 1].through : null;
            return (
              <tr key={through ?? "last"}>
                <th scope="row">
                  {lower !== null && korean(lower) + " 초과"}
                  {lower !== null && through !== null && " ~ "}
                  {through !== null && korean(through) + " 이하"}
                </th>
                <td>{korean(amount)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p>
        차주 단위 DSR은 은행권 {dsr.bank}%, 제2금융권 {dsr.other}%를 적용합니다.
      </p>
    </>
  );
}

export function CreditSources() {
  return (
    <>
      <a href={source} target="_blank" rel="noreferrer">
        금융위 · 주택담보대출 행정지도와 생애최초 요건
      </a>
      {supervisors.map(({ name, annex }, i) => (
        <a
          key={name}
          href={lawPdf(laws[i].file)}
          target="_blank"
          rel="noreferrer"
        >
          {name} 별표 {annex} · {laws[i].from} 시행
        </a>
      ))}
    </>
  );
}
