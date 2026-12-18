"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import type { SavedWord } from "@/lib/practice/saved-words";

function day(offset = 0) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, "0")).join("-");
}

function read(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
    window.dispatchEvent(new Event("study-change"));
    return true;
  } catch { return false; }
}
function subscribe(refresh: () => void) {
  window.addEventListener("storage", refresh);
  window.addEventListener("study-change", refresh);
  window.addEventListener("pageshow", refresh);
  return () => {
    window.removeEventListener("storage", refresh);
    window.removeEventListener("study-change", refresh);
    window.removeEventListener("pageshow", refresh);
  };
}
function useStored(key: string) {
  return useSyncExternalStore(subscribe, () => read(key) ?? "", () => null);
}

const repeatKey = "dictation:repeat";
export function repeatCount() {
  const count = Number(read(repeatKey));
  return [2,3,5].includes(count) ? count : 1;
}
export function RepeatControl() {
  const saved = useStored(repeatKey);
  return <label className="flex items-center gap-1 text-xs text-muted-foreground">
    <span><span className="max-sm:sr-only">문장 </span>반복</span>
    <select className="rounded-lg border bg-background p-2 text-foreground max-sm:h-10" value={saved || "1"}
      onChange={e => write(repeatKey, e.target.value)} aria-label="문장 반복 횟수">
      {[1,2,3,5].map(n => <option key={n} value={n}>{n}회</option>)}
    </select>
  </label>;
}

type Daily = { ms: number; total: number; correct: number };
type History = Record<string, Daily>;
function parse<T>(raw: string | null): Record<string,T> {
  try {
    const data = JSON.parse(raw || "{}");
    return data && typeof data === "object" && !Array.isArray(data) ? data : {};
  } catch { return {}; }
}
function statsKey(user: string) { return "dictation:days:" + user; }

export function recordStudy(user: string, ms: number, answer?: boolean) {
  const key = statsKey(user);
  const history: History = parse(read(key));
  const today = day();
  const entry = history[today] ?? { ms: 0, total: 0, correct: 0 };
  entry.ms += ms;
  if (answer !== undefined) {
    entry.total++;
    if (answer) entry.correct++;
  }
  history[today] = entry;
  write(key, JSON.stringify(history));
}

export function useStudyTime(user: string, active: boolean) {
  useEffect(() => {
    if (!active) return;
    let last = Date.now();
    let until = document.hidden ? 0 : last + 60000;
    function flush() {
      const now = Date.now();
      const elapsed = Math.min(now, until) - last;
      if (elapsed > 0) recordStudy(user, elapsed);
      last = now;
    }
    function resume() {
      const now = Date.now();
      if (now > until) flush();
      until = document.hidden ? 0 : now + 60000;
    }
    function visibility() {
      flush();
      resume();
    }
    const timer = setInterval(flush, 15000);
    window.addEventListener("keydown", resume);
    window.addEventListener("pointerdown", resume);
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      clearInterval(timer);
      window.removeEventListener("keydown", resume);
      window.removeEventListener("pointerdown", resume);
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", visibility);
      flush();
    };
  }, [user, active]);
}

export function StudyStats({ user }: { user: string }) {
  const raw = useStored(statsKey(user));
  if (raw === null) return null;
  const history: History = parse(raw);
  const line = (date: string) => {
    const item = history[date];
    const seconds = Math.floor((item?.ms || 0) / 1000);
    return <span className="tabular-nums">{Math.floor(seconds/60)}분 {seconds%60}초 · {item?.total
      ? `정답률 ${Math.round(item.correct * 100 / item.total)}% (${item.correct}/${item.total})` : "채점 전"}</span>;
  };
  return <details className="rounded-2xl border p-4 text-sm">
    <summary className="cursor-pointer font-medium">오늘 학습 · {line(day())}</summary>
    <p className="my-3 text-xs text-muted-foreground">최근 7일 · 이 브라우저 기준 · 정답 보기는 오답으로 계산해요.</p>
    {Array.from({length:7}, (_, i) => day(-i)).map(date =>
      <div key={date} className="flex justify-between border-t py-2">{date.slice(5)}{line(date)}</div>)}
  </details>;
}

const intervals = [1,3,7,14,30];
type Schedule = { due: string; level: number };
export function WordReview({ rows, user }: { rows: SavedWord[]; user: string }) {
  const key = "dictation:cards:" + user;
  const raw = useStored(key);
  const [queue, setQueue] = useState<number[]>([]);
  const [shown, setShown] = useState(false);
  const [failed, setFailed] = useState(false);
  const card = rows.find(row => row.id === queue[0]);
  useStudyTime(user, Boolean(card));
  if (raw === null) return null;
  const schedule = parse<Schedule>(raw);
  const due = rows.filter(row => (schedule[row.id]?.due ?? "") <= day());
  const next = rows.map(row => schedule[row.id]?.due).sort()[0];
  const level = Math.min(schedule[card?.id ?? -1]?.level ?? 0, intervals.length - 1);
  function rate(known: boolean) {
    if (!card) return;
    const latest = parse<Schedule>(read(key));
    latest[card.id] = { due: day(known ? intervals[level] : 0), level: known ? level + 1 : 0 };
    setFailed(!write(key, JSON.stringify(latest)));
    setShown(false);
    setQueue(queue.slice(1));
  }
  return <section className="grid gap-3 rounded-2xl bg-muted p-4 text-sm">
    <p className="text-xs text-muted-foreground">간격 복습 · 이 브라우저와 현재 페이지 기준</p>
    {failed && <p role="alert">복습 일정을 저장하지 못했어요.</p>}
    {card ? <>
      <div className="flex items-center justify-between">남은 단어 {queue.length}개
        <Button variant="ghost" size="sm" onClick={() => setQueue([])}>그만하기</Button></div>
      <strong lang="en" className="text-center text-xl">{card.word}</strong>
      {shown ? <>
        <p className="text-center">{card.meaning}</p>
        <p lang="en">{card.sentence_text}</p>
        <p>{card.sentence_ko}</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => rate(false)}>오늘 다시</Button>
          <Button onClick={() => rate(true)}>기억함 · {intervals[level]}일 뒤</Button>
        </div>
      </> : <Button onClick={() => setShown(true)}>뜻 보기</Button>}
    </> : due.length ? <Button onClick={() => { setShown(false); setQueue(due.map(row => row.id)); }}>오늘 복습 {due.length}개 시작</Button>
      : <p>복습 완료 · 다음 복습 {next}</p>}
  </section>;
}
