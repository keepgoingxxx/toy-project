import type { PracticeSentence } from "./material";

// 기존 두 구간을 병합한 뒤의 원본 시작·끝, 검토한 시작·끝(초).
// 영어 자막 https://www.english-video.net/v/en/2225 의 본편 시각에 인트로 12초를 포함한다.
const outbreak = [
  [17.5, 23, 17.504, 22.959],
  [23.5, 29.5, 23.819, 29.656],
  [30, 36.5, 30.256, 36.637],
  [37.5, 43.5, 37.877, 44.457],
  [44, 47.5, 44.457, 47.238],
  [48.5, 53.5, 48.438, 53.929],
  [53.5, 58.5, 53.929, 59.792],
  [59.5, 63, 59.792, 63.679],
  [63.5, 69.5, 63.679, 70.081],
  [70, 75.5, 70.081, 75.179],
  [76, 79.5, 76.129, 79.093],
  [80, 82, 80.023, 81.758],
] as const;

// DB 원문과 학습 기록은 유지한다. 재분석되거나 다음 구간과 겹치면 적용하지 않는다.
export function reviewedTiming(id: string, rows: PracticeSentence[]) {
  if (id !== "6Af6b_wyiwI" || rows.length < outbreak.length ||
      outbreak.some(([a, b], i) => rows[i].start !== a || rows[i].end !== b) ||
      rows[outbreak.length]?.start < outbreak[outbreak.length - 1][3]) return rows;
  const result = rows.slice();
  outbreak.forEach(([, , start, end], i) => {
    result[i] = { ...rows[i], start, end };
  });
  return result;
}
