import { Field } from "./Inputs";
import { stale } from "./policyRules";
import type { Mortgage } from "./mortgage";
import {
  hasRatePeriod,
  stressFor,
  stressPolicy,
  withinStressWindow,
} from "./stress";

type Props = {
  s: Mortgage;
  set: (patch: Partial<Mortgage>) => void;
  errors: Partial<Record<keyof Mortgage, string>>;
};

export function StressRate({ s, set, errors }: Props) {
  const pricing = stressFor(s);
  const mixed = s.rateType === "mixed";
  const fixed = s.rateType === "fixed";
  const manual = !fixed && s.stressOverride !== null;
  const showRate = pricing && !errors.stressOverride && !errors.rate;
  return (
    <div className="stressSettings">
      {hasRatePeriod(s.rateType) && (
        <div className="ratePeriod">
          <Field
            label={mixed ? "초기 고정 기간" : "금리 변경 주기"}
            unit="년"
            value={s.periodYears}
            onChange={(periodYears) => set({ periodYears })}
            error={errors.periodYears}
          />
          <div className="periodChoices">
            {[3, 5, 10].map((years) => (
              <button
                type="button"
                key={years}
                disabled={years > s.years}
                aria-pressed={s.periodYears === years}
                onClick={() => set({ periodYears: years })}
              >
                {years}년
              </button>
            ))}
          </div>
          <small>
            {mixed
              ? "처음 금리가 고정된 뒤 변동금리로 바뀝니다."
              : "정해진 주기마다 금리가 바뀝니다."}
          </small>
        </div>
      )}
      <section className="stressBox" aria-label="스트레스 DSR">
        <div className="stressHead">
          <b>스트레스 DSR</b>
          <span>
            {manual ? "직접 입력" : pricing ? "자동 적용" : "확인 필요"}
          </span>
        </div>
        {manual && (
          <Field
            label="금융사 확인 스트레스 가산금리"
            unit="%p"
            value={s.stressOverride ?? NaN}
            onChange={(stressOverride) => set({ stressOverride })}
            error={errors.stressOverride}
          />
        )}
        <div aria-live="polite" aria-atomic="true">
          {pricing ? (
            <>
              {showRate && (
                <div className="stressEquation">
                  <span>약정 {s.rate}%</span>
                  <strong>+{pricing.applied}%p</strong>
                  <span>
                    → 심사 <b>{pricing.assessedRate}%</b>
                  </span>
                </div>
              )}
              {fixed ? (
                <small>전 기간 고정금리에는 가산금리가 없습니다.</small>
              ) : (
                <small className="stressRule">
                  {pricing.rule.name} · {pricing.rule.stage}단계
                  <br />
                  {pricing.rule.base}%p × 기본 {pricing.rule.basic}% × 유형{" "}
                  {pricing.weight}%
                  {manual && ` = 자동 계산 ${pricing.automatic}%p`}
                </small>
              )}
            </>
          ) : (
            <small>
              {errors.area
                ? "주소의 지역을 확인하면 가산금리를 계산합니다."
                : "상환 기간과 금리 조건을 확인해 주세요."}
            </small>
          )}
        </div>
        <div className="stressFoot">
          <a href={stressPolicy.source} target="_blank" rel="noreferrer">
            은행연합회 · {stressPolicy.label}
          </a>
          {!fixed && (pricing || manual) && (
            <button
              type="button"
              onClick={() =>
                set({
                  stressOverride: manual ? null : (pricing?.automatic ?? null),
                })
              }
            >
              {manual ? "자동 계산으로 복귀" : "금융사 확인값 사용"}
            </button>
          )}
        </div>
        {manual && (
          <small>주소나 금리 조건을 바꾸면 자동 계산으로 돌아갑니다.</small>
        )}
        {!fixed && (!withinStressWindow() || stale(stressPolicy.checkedAt)) && (
          <small className="stressCaution">
            {withinStressWindow()
              ? "공시 확인 후 14일이 지났습니다."
              : "현재는 공시 적용 기간 밖입니다."}{" "}
            최신 가산금리를 금융사에 확인하세요.
          </small>
        )}
      </section>
    </div>
  );
}
