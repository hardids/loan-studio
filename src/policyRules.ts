export const codeSource = "https://www.code.go.kr/stdcode/regCodeL.do";
export const zoneSource =
  "https://rt.molit.go.kr/pt/gis/gis.do?mobileAt=&srhThingSecd=E";
export const bankSource = "https://portal.kfb.or.kr/compare/stress_loan.php";
export const fscSource = (id: number) => "https://www.fsc.go.kr/no010101/" + id;

const provinceNames = [
  "서울 서울특별시",
  "경기 경기도",
  "인천 인천광역시",
  "부산 부산광역시",
  "대구 대구광역시",
  "대전 대전광역시",
  "광주 광주광역시",
  "울산 울산광역시",
  "세종 세종특별자치시",
  "강원 강원도 강원특별자치도",
  "충북 충청북도",
  "충남 충청남도",
  "전북 전라북도 전북특별자치도",
  "전남 전라남도",
  "경북 경상북도",
  "경남 경상남도",
  "제주 제주도 제주특별자치도",
  "전남광주 전남광주통합특별시",
].map((group) => group.split(" "));

export function provinceOf(name: string) {
  return provinceNames.find((aliases) => aliases.includes(name))?.[0];
}

export function koreaDate(now: number) {
  return new Date(now + 9 * 3600_000).toISOString().slice(0, 10);
}

export function lastCheck(timestamp: string) {
  return koreaDate(Date.parse(timestamp)).replaceAll("-", ".");
}

export function stale(timestamp: string, now = Date.now()) {
  return now - Date.parse(timestamp) >= 14 * 86400_000;
}

// 공시표와 같은 소수 둘째 자리까지 반올림. base는 %p, 나머지는 %.
export function premium(base: number, basic: number, weight: number) {
  return Math.round((Math.round(base * 100) * basic * weight) / 10000) / 100;
}
