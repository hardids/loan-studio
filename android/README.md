# 상환노트 안드로이드 앱

Android 9 이상과 최신 Android 시스템 WebView를 사용합니다. 웹과 앱이 [화면과 계산 로직](../src/App.tsx)을 공유합니다. Gradle이 앱 전용 Vite 진입점과 계산기, 글꼴, 공시 기준을 하나의 APK에 넣습니다. 앱은 [WebViewAssetLoader](https://developer.android.com/develop/ui/views/layout/webapps/load-local-content)를 통해 패키지 내부의 HTTPS 주소에서 시작합니다.

## 빌드

저장소 루트에서 실행합니다. Node.js 24, JDK 17 이상, Android SDK Platform 36, Build Tools 35.0.0과 Platform Tools가 필요합니다. Android Studio를 쓸 때는 먼저 루트에서 npm 의존성을 설치하고 `android/`를 프로젝트로 엽니다.

```sh
npm ci
npm test
npm run android:test
npm run android:apk
```

| 용도 | 파일 |
|---|---|
| 휴대폰 설치 및 사용성 확인 | `android/app/build/outputs/apk/preview/app-preview.apk` |
| 가상 기기 자동 테스트 | `android/app/build/outputs/apk/debug/app-debug.apk` |

미리보기는 코드와 리소스를 최적화하고 디버깅을 끈 빌드입니다. 두 APK 모두 이 개발 환경의 디버그 키로 서명하며, 별도 앱 ID를 사용합니다. 미리보기 업데이트는 같은 서명 키로 만든 APK로 진행하세요. 스토어에 배포할 때는 별도 릴리스 서명이 필요합니다. 키를 저장소에 넣지 않습니다.

일반 환경에서는 `JAVA_HOME`과 `ANDROID_HOME`을 따릅니다. 이 데스크톱에서는 `%LOCALAPPDATA%\LoanStudio` 아래의 JDK와 SDK도 자동으로 찾습니다. 앱을 빌드해도 웹 배포 폴더 `dist/`와 GitHub Pages는 변경되지 않습니다.

## 공시와 오프라인 동작

- 앱을 시작할 때 [main의 공시 JSON](https://raw.githubusercontent.com/hardids/loan-studio/main/src/policy.json)을 확인합니다. 2초 안에 받지 못하면 직전에 저장한 호환 자료나 APK에 포함한 공시로 시작합니다. 네트워크가 연결돼 있으면 4초 후 한 번 더 시도합니다. 화면에 표시한 확인일과 적용 기간을 확인하세요.
- 공시의 필수 필드, 지역 목록, 금리 구간, 시가 상한과 변경 이력을 검사합니다. 일부 항목의 확인 시각이 이전으로 돌아가거나 현재 버전에서 읽을 수 없는 자료는 적용하지 않습니다. 확인 시각이 새로워진 자료만 저장합니다.
- 연결이 복구되거나 마지막 확인에서 30분 이상 지난 후 앱으로 돌아오면 다시 조회합니다. **주택 매매 → 다시 확인**으로 직접 확인할 수도 있습니다. 계산 중 새 자료가 도착하면 적용 여부를 선택합니다. 즉시 적용하면 입력값이 초기화됩니다. 미루면 다음 새 실행에서 반영됩니다.
- 대출 조건과 선택한 주소는 앱이 공시 요청에 포함하거나 로컬 저장소에 기록하지 않습니다. 주소 검색을 열면 카카오 우편번호 서비스를 불러오고 검색어는 해당 서비스에서 처리합니다. 공식 자료 링크는 외부 브라우저로 엽니다.
- 행안부 자료와 국토부 공시 대조 및 GitHub Issues 알림은 기존 GitHub Actions에서 실행합니다. 앱에서 조회하는 시점은 `main`의 데이터 커밋 기준이라 Pages 배포 시점과 다를 수 있습니다. 안드로이드 푸시 알림을 별도로 보내지 않습니다.
- 실행 코드나 지원하는 공시 형식이 바뀌면 새 APK가 필요합니다. 웹 배포는 앱을 교체하지 않습니다.

## 가상 기기 검증

Android 16(API 36) 가상 기기에서 디버그 APK를 검증했습니다. 아래 예시의 `emulator-5596`을 `adb devices`에 표시되는 테스트용 가상 기기로 바꿔 사용하세요.

```sh
adb -s emulator-5596 install -r android/app/build/outputs/apk/debug/app-debug.apk
npm run android:device -- emulator-5596
```

테스트는 해당 가상 기기의 디버그 앱만 대상으로 합니다. 화면을 다시 열며 임시 모의 공시를 사용하므로 진행 중이던 계산은 초기화됩니다. 테스트 종료 시 기존 공시 캐시를 복원합니다. 원 단위 반올림과 비교, 예산 역산과 중도상환표, 검색 실패 시 직접 선택, 뒤로 가기, 공시 교체와 오프라인 복구를 확인합니다. 외부 주소 서비스의 실시간 검색과 공시 원문 링크는 별도로 점검합니다.
