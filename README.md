# 대출 계산기

[계산기 열기](https://hardids.github.io/loan-studio/) · [공시 갱신과 배포 이력](https://github.com/hardids/loan-studio/actions/workflows/pages.yml)

## 공시 자동 갱신

GitHub Actions가 매일 한국 시간 00시 23분과 12시 23분에 다음 자료를 확인합니다. 예약 실행은 [GitHub의 처리 상황](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)에 따라 늦어질 수 있습니다.

- [국토교통부 실거래가 공개시스템](https://rt.molit.go.kr/pt/gis/gis.do?mobileAt=&srhThingSecd=E)의 현재 지정 목록에서 투기과열지구와 조정대상지역을 읽습니다. 주소 검색은 시도와 시군구 명칭을 사용합니다. 양쪽에 해당하면 투기과열지구 기준을 적용합니다.
- [금융위원회 보도자료](https://www.fsc.go.kr/no010101?srchKey=cn&srchText=스트레스%20DSR)에서 지역별 단계, 기본 비율, 금리 유형별 적용 비율을 확인합니다. [은행연합회 공시](https://portal.kfb.or.kr/compare/stress_loan.php)의 한국 시간 기준 적용 기간, 변동형 금리, 혼합형·주기형 적용표와 일치해야 반영합니다. 금리 계산은 공시표처럼 소수 둘째 자리까지 반올림합니다.
- [국가법령정보센터](https://www.law.go.kr/행정규칙/은행업감독규정)에서 은행·보험·저축은행·상호금융·여신전문금융 감독규정의 현행 주택담보대출 별표를 조회합니다. 일반 및 생애최초 LTV·DTI, 우대 금액 상한, 은행권과 제2금융권의 차주 단위 DSR을 읽습니다. 제2금융권을 하나로 표시하므로 네 업권의 비율이 일치해야 합니다.
- [금융위 행정지도 시행 목록](https://better.fsc.go.kr/fsc_new/status/adminMap/OpertnList.do?muNo=145&stNo=11)에서 주택담보대출에 대한 리스크관리 기준을 찾습니다. 유효기간과 세부 시행일을 확인하고 규제지역 일반 LTV, 수도권·규제지역 생애최초 LTV와 전입 기한, 주택 시가별 상한, 생애최초 보유 이력과 예외 안내를 반영합니다. 사업자·이주비 등 다른 대출의 한도표는 제외합니다. 최근 확인한 원문은 계산기의 **계산 범위와 공식 근거**에서 열 수 있습니다.

변경이 있거나 마지막 확인 기록에서 7일이 지나면 해당 항목의 확인 시각을 기록합니다. 단위 테스트, PC·모바일 브라우저 테스트와 빌드를 통과하면 봇이 [공시 데이터](src/policy.json) 한 파일만 main에 커밋하고 같은 실행에서 검증한 사이트를 GitHub Pages에 배포합니다. 일반 main 푸시는 저장소에 있는 기준으로 테스트 후 배포합니다. 이용자가 입력한 주소와 대출 조건은 갱신 작업에 전달되지 않습니다.

## 확인이 필요할 때

- 연결 실패, 지역 수 불일치, 동 단위 예외, 대규모 지정 변동, 공시표 형식이나 만기 구간 변경, 기간 만료, 기관 간 불일치가 있으면 해당 항목의 기존 값을 유지합니다. 정상 검증한 다른 항목은 독립적으로 갱신합니다. Actions의 `review` 작업이 실패로 표시되며 실행 요약에서 사유를 확인할 수 있습니다.
- 감독규정과 행정지도는 같은 한도 계산에 쓰이므로 함께 검증합니다. 검증이 실패하면 두 자료 모두 직전 확인본을 유지합니다. 마지막 확인에서 14일이 지나거나 금리 적용 기간 또는 행정지도 유효기간이 끝나면 화면에 주의를 표시합니다.
- 무주택 세대의 일반 구입자금대출 기준입니다. 새 자격 요건이나 예외 유형, 만기 제한 및 경과규정 변경은 별도 검토가 필요합니다. 생애최초 우대 적용은 사용자가 선택하며 금융사의 개인별 심사를 대신하지 않습니다.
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
