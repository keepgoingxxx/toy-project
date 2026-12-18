import type { PracticeVideo } from "./videos";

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

// 앞뒤에 빈 시간이 있을 때만 여유를 둔다. 수동 보정은 0.1초 단위다.
export function segment(video: PracticeVideo, i: number, shift: number, trim: Trim) {
  const { sentences, durationSec } = video;
  const s = sentences[i];
  const before = Math.max(0, s.start - (sentences[i - 1]?.end ?? 0));
  const after = Math.max(0, (sentences[i + 1]?.start ?? durationSec) - s.end);
  const minLength = Math.min(0.25, s.end - s.start);
  const start = Math.max(0, Math.min(durationSec - minLength,
    s.start - Math.min(0.12, before / 2) + shift + trim.start / 10));
  const end = Math.min(durationSec, Math.max(start + minLength,
    s.end + Math.min(0.15, after / 2) + shift + trim.end / 10));
  return { start, end };
}
