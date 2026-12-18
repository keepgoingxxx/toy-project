import index from "./data/alignment-index.json";
import { segment, zeroTrim, type Trim } from "./segment";
import type { PracticeVideo } from "./videos";

// scripts/align_english.py와 같은 단어 단위 FNV-1a. 문장 번호를 신뢰하지 않는다.
function key(text: string) {
  let hash = 2166136261;
  for (const c of (text.toLowerCase().match(/[a-z]+/g) ?? []).join(" ")) {
    hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
  }
  return hash >>> 0;
}

export function audioMatch(video: PracticeVideo, i: number): Trim | null {
  const line = video.sentences[i];
  if (!line || /\d/.test(line.text) || !Object.hasOwn(index, video.id)) return null;
  const hash = key(line.text);
  const matches = index[video.id as keyof typeof index].filter(([id]) => id === hash);
  if (matches.length !== 1) return null;
  const [, first, last] = matches[0];
  const base = segment(video, i, 0, zeroTrim);
  const start = Math.round((first / 1000 - base.start) * 10);
  const end = Math.round((last / 1000 - base.end) * 10);
  const change = Math.max(Math.abs(start), Math.abs(end));
  if (change < 2 || change > 20) return null;
  const candidate = segment(video, i, 0, { start, end });
  if (Math.abs(candidate.start - first / 1000) > 0.06 || Math.abs(candidate.end - last / 1000) > 0.06) return null;
  return { start, end };
}
