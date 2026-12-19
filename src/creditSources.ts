// The attachment ID changes on each revision, including unrelated amendments.
export const supervisors = [
  { name: "은행업감독규정", annex: 6 },
  { name: "보험업감독규정", annex: 21 },
  { name: "상호저축은행업감독규정", annex: 5 },
  { name: "상호금융업감독규정", annex: 2 },
  { name: "여신전문금융업감독규정", annex: 3 },
] as const;
export const lawPdf = (file: number) =>
  "https://www.law.go.kr/LSW/flDownload.do?flSeq=" + file;
export const guidancePage = (id: number) =>
  "https://better.fsc.go.kr/fsc_new/status/adminMap/OpertnDetail.do?muNo=145&postNo=" +
  id +
  "&stNo=11";
