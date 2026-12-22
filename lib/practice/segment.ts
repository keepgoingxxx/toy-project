export type Trim = { start: number; end: number };
export const zeroTrim: Trim = { start: 0, end: 0 };
const fallback = new Map<string, string>();
const event = "dictation-trim-change";

export function subscribeTrim(refresh: () => void) {
  window.addEventListener(event, refresh);
  window.addEventListener("storage", refresh);
  return () => {
    window.removeEventListener(event, refresh);
    window.removeEventListener("storage", refresh);
  };
}

export function readTrim(key: string) {
  try {
    return fallback.get(key) ?? localStorage.getItem(key);
  } catch {
    return fallback.get(key) ?? null;
  }
}

export function parseTrim(raw: string | null): Trim {
  if (!raw) return zeroTrim;
  try {
    const { start, end } = JSON.parse(raw);
    if ([start, end].every((v) => Number.isInteger(v) && Math.abs(v) <= 20)) return { start, end };
  } catch {
    // 손상된 보정값은 사용하지 않는다.
  }
  return zeroTrim;
}

export function saveTrim(key: string, value: Trim) {
  const raw = JSON.stringify(value);
  try {
    if (value.start || value.end) localStorage.setItem(key, raw);
    else localStorage.removeItem(key);
    fallback.delete(key);
  } catch {
    fallback.set(key, raw);
  }
  window.dispatchEvent(new Event(event));
}

// 작은 자막 겹침은 양쪽에 같은 경계를 사용한다. 짧은 감탄사나 동시 발화는 자르지 않는다.
function sharedEdge(left?: { start: number; end: number }, right?: { start: number; end: number }) {
  if (!left || !right) return;
  const overlap = left.end - right.start;
  const edge = (left.end + right.start) / 2;
  if (overlap > 0 && overlap <= 0.400001 && edge - left.start >= 0.5 && right.end - edge >= 0.5) return edge;
}

// 앞뒤에 빈 시간이 있을 때만 여유를 둔다. 수동 보정은 0.1초 단위다.
export function segment(video: { durationSec: number; sentences: { start: number; end: number }[] }, i: number, shift: number, trim: Trim) {
  const { sentences, durationSec } = video;
  const s = sentences[i];
  const before = Math.max(0, s.start - (sentences[i - 1]?.end ?? 0));
  const after = Math.max(0, (sentences[i + 1]?.start ?? durationSec) - s.end);
  const first = sharedEdge(sentences[i - 1], s) ?? s.start;
  const last = sharedEdge(s, sentences[i + 1]) ?? s.end;
  const minLength = Math.min(0.25, s.end - s.start);
  const left = first - Math.min(0.12, before / 2) + trim.start / 10;
  const right = last + Math.min(0.15, after / 2) + trim.end / 10;
  // 영상 전체 이동으로 첫 문장이나 마지막 문장의 재생 길이가 줄지 않게 한다.
  const offset = shift < 0 ? Math.max(shift, -Math.max(0, left))
    : Math.min(shift, Math.max(0, durationSec - right));
  const start = Math.max(0, Math.min(durationSec - minLength, left + offset));
  const end = Math.min(durationSec, Math.max(start + minLength, right + offset));
  return { start, end };
}
