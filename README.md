# 대출 계산기

[계산기 열기](https://hardids.github.io/loan-studio/) · [공시 갱신과 배포 이력](https://github.com/hardids/loan-studio/actions/workflows/pages.yml)

## 공시 자동 갱신

GitHub Actions가 매일 한국 시간 00시 23분과 12시 23분에 다음 자료를 확인합니다. 예약 실행은 [GitHub의 처리 상황](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)에 따라 늦어질 수 있습니다.

- [국토교통부 실거래가 공개시스템](https://rt.molit.go.kr/pt/gis/gis.do?mobileAt=&srhThingSecd=E)의 현재 지정 목록에서 투기과열지구와 조정대상지역을 읽습니다. 주소 검색은 시도와 시군구 명칭을 사용합니다. 양쪽에 해당하면 투기과열지구 기준을 적용합니다.
- [금융위원회 보도자료](https://www.fsc.go.kr/no010101?srchKey=cn&srchText=스트레스%20DSR)에서 지역별 단계, 기본 비율, 금리 유형별 적용 비율을 확인합니다. [은행연합회 공시](https://portal.kfb.or.kr/compare/stress_loan.php)의 한국 시간 기준 적용 기간, 변동형 금리, 혼합형·주기형 적용표와 일치해야 반영합니다. 금리 계산은 공시표처럼 소수 둘째 자리까지 반올림합니다.

변경이 있거나 마지막 확인 기록에서 7일이 지나면 해당 항목의 확인 시각을 기록합니다. 단위 테스트, PC·모바일 브라우저 테스트와 빌드를 통과하면 봇이 [공시 데이터](src/policy.json) 한 파일만 main에 커밋하고 같은 실행에서 검증한 사이트를 GitHub Pages에 배포합니다. 일반 main 푸시는 저장소에 있는 기준으로 테스트 후 배포합니다. 이용자가 입력한 주소와 대출 조건은 갱신 작업에 전달되지 않습니다.

## 확인이 필요할 때

- 연결 실패, 지역 수 불일치, 동 단위 예외, 대규모 지정 변동, 공시표 형식이나 만기 구간 변경, 기간 만료, 기관 간 불일치가 있으면 해당 항목의 기존 값을 유지합니다. 정상 검증한 다른 항목은 독립적으로 갱신합니다. Actions의 `review` 작업이 실패로 표시되며 실행 요약에서 사유를 확인할 수 있습니다.
- 확인 기록이 14일 이상 지났거나 금리 적용 기간을 벗어나면 화면에 주의를 표시합니다. 실제 심사에는 금융사 확인값을 사용할 수 있습니다. LTV·DTI 한도율 자체의 개정이나 신규 대출 제도, 경과규정 등은 수동 검토 대상입니다.
- 즉시 재확인하려면 [Actions](https://github.com/hardids/loan-studio/actions/workflows/pages.yml)에서 **Run workflow**로 main을 실행합니다. 확인 시각 기록 옵션을 체크하면 이번에 검증한 항목의 확인 시각도 갱신됩니다. 커밋 후 배포만 실패한 경우에도 수동 실행으로 재배포할 수 있습니다.
- 잘못 반영된 자료는 자동화 일정을 일시 중단하고 해당 데이터 커밋을 `git revert`로 되돌립니다. 파싱 규칙과 테스트를 수정하고 원문을 재검증한 뒤 일정을 복구합니다.

## 개발과 검증

Node.js 24에서 `npm ci` 후 `npm run dev`로 실행합니다.

```sh
npm run policy:check
npm run policy:update
npm test
npx playwright test
npm run build
```

`policy:check`는 조회만 수행합니다. `policy:update`는 검증된 변경 사항을 로컬 파일에 저장합니다. 브라우저 테스트는 Playwright Chromium 또는 환경 변수 `CHROME_CHANNEL=chrome`으로 설치된 Chrome을 사용합니다. 과거 사례는 고정한 2026년 하반기 자료로 재현하며 갱신 대상 데이터도 별도 테스트합니다.
