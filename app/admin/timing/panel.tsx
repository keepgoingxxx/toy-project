"use client";

import { useRef, useState, useTransition } from "react";
import { YouTubePlayer, type PlayerHandle } from "@/components/dictation/youtube-player";
import { clipCount, clipRange } from "@/lib/transcription/clips";
import { formatDuration } from "@/lib/practice/format-duration";
import type { Point } from "@/lib/practice/timing-overrides";
import { analyzeTiming, saveTiming } from "./actions";

type Video = { id: string; title: string; durationSec: number };
type Result = Awaited<ReturnType<typeof analyzeTiming>>;
const options = { first: "1차", second: "2차", original: "원본" } as const;
type Choice = keyof typeof options;
const button = "rounded-lg border px-3 py-2 text-sm disabled:opacity-50";
const clock = (p: Point) => `${p.start.toFixed(2)}~${p.end.toFixed(2)}초`;
const delta = (n: number) => (n > 0 ? "+" : "") + n.toFixed(2);

function Summary({ items }: { items: NonNullable<Result["items"]> }) {
  const paired = items.filter((r) => r.first && r.second);
  if (!paired.length) return <p>두 분석이 모두 일치하는 문장이 없어 평균을 계산할 수 없어요.</p>;
  const stats = (key: "first" | "second") => {
    const diffs = paired.map((row) => {
      const point = row[key]!;
      return [Math.abs(row.current.start - point.start), Math.abs(row.current.end - point.end)];
    });
    const mean = diffs.reduce((sum, [a, b]) => sum + a + b, 0) / (2 * paired.length);
    return (
      <p>
        {options[key]} · 평균 차이 {mean.toFixed(2)}초 · 시작 또는 끝이 1초 이상 다른 문장{" "}
        {diffs.filter(([a, b]) => Math.max(a, b) >= 1).length}개
      </p>
    );
  };
  return (
    <div className="mt-2 border-t pt-2">
      <p>공통 {paired.length}문장 · 현재 시각과의 절대 차이</p>
      {stats("first")}
      {stats("second")}
    </div>
  );
}

export function TimingPanel({ videos }: { videos: Video[] }) {
  const [video, setVideo] = useState(videos[0]);
  const [idx, setIdx] = useState(0);
  const [result, setResult] = useState<Result>();
  const [choices, choose] = useState<Record<number, Choice | undefined>>({});
  const [busy, transition] = useTransition();
  const [message, say] = useState("");
  const player = useRef<PlayerHandle>(null);
  const selected = (result?.items ?? []).flatMap((item) => {
    const key = choices[item.index];
    const point = key && item[key];
    return point ? [{ index: item.index, source: item.source, ...point }] : [];
  });
  const clear = () => {
    player.current?.stop();
    choose({});
    say("");
    setResult(undefined);
  };
  const analyze = (run: boolean) => {
    clear();
    transition(async () => {
      try {
        setResult(await analyzeTiming(video.id, idx, run));
      } catch {
        say("분석 요청에 실패했어요. 잠시 후 다시 시도하세요.");
      }
    });
  };
  const save = () => {
    if (
      !result?.items ||
      !selected.length ||
      !window.confirm(`선택한 ${selected.length}문장의 시간을 모든 사용자에게 적용할까요?`)
    )
      return;
    const revision = result.revision;
    transition(async () => {
      try {
        const error = await saveTiming(video.id, revision, selected);
        if (error) return say(error);
        clear();
        say("저장했어요. 다음 연습부터 선택한 시간으로 재생돼요.");
      } catch {
        say("저장 결과를 확인할 수 없어요. 다시 조회하세요.");
      }
    });
  };
  return (
    <div className="space-y-4">
      <fieldset disabled={busy} className="grid gap-2 sm:grid-cols-[1fr_auto_auto_auto]">
        <select
          aria-label="영상"
          className={button + " min-w-0 bg-background"}
          value={video.id}
          onChange={(e) => {
            clear();
            setVideo(videos[e.target.selectedIndex]);
            setIdx(0);
          }}
        >
          {videos.map((v) => (
            <option key={v.id} value={v.id}>
              {v.title}
            </option>
          ))}
        </select>
        <select
          aria-label="분석 구간"
          className={button + " bg-background"}
          value={idx}
          onChange={(e) => {
            clear();
            setIdx(Number(e.target.value));
          }}
        >
          {Array.from({ length: clipCount(video.durationSec) }, (_, i) => {
            const r = clipRange(i, video.durationSec);
            return (
              <option key={i} value={i}>
                {formatDuration(r.at)} ~ {formatDuration(r.until)}
              </option>
            );
          })}
        </select>
        <button className={button} onClick={() => analyze(false)}>
          저장값 조회
        </button>
        <button className={button + " bg-primary text-primary-foreground"} onClick={() => analyze(true)}>
          {busy ? "처리 중…" : "구간 재분석"}
        </button>
      </fieldset>
      <p className="text-xs text-muted-foreground">
        구간마다 Gemini 분석 2회를 요청해요. 모델 전환 시 호출이 늘어날 수 있어요. 분석만으로는 저장되지 않아요.
      </p>
      <p role="status">{message || result?.error}</p>
      {result && (
        <div className="rounded-xl bg-muted p-3 text-sm">
          API 호출 {result.usage.calls}회 · 보고된 토큰{" "}
          {result.usage.reported ? result.usage.tokens.toLocaleString() : "정보 없음"}
          {result.items && (
            <>
              {" "}
              · 1차 {(result.firstMs / 1000).toFixed(1)}초 · 2차 {(result.secondMs / 1000).toFixed(1)}초
              <p>
                전체 {result.items.length}문장 · 1차 일치 {result.items.filter((r) => r.first).length} · 2차 확인{" "}
                {result.items.filter((r) => r.second).length}
              </p>
              {result.usage.calls > 0 && <Summary items={result.items} />}
              {result.warnings.map((w) => (
                <p key={w}>{w}</p>
              ))}
            </>
          )}
        </div>
      )}
      {result?.items && (
        <>
          <div className="sticky top-14 z-10 mx-auto max-w-lg bg-background pb-2">
            <YouTubePlayer key={video.id} videoId={video.id} ref={player} />
            <div className="mt-2 flex items-center justify-between gap-2 text-xs">
              <span>현재 대비 시작 / 끝 (초)</span>
              <button
                className={button + " bg-primary text-primary-foreground"}
                disabled={busy || !selected.length}
                onClick={save}
              >
                선택 {selected.length}개 적용
              </button>
            </div>
          </div>
          {result.items.map((item) => (
            <fieldset key={item.index} disabled={busy} className="rounded-xl border bg-card p-4">
              <legend className="px-1 text-xs text-muted-foreground">{item.index + 1}번 문장</legend>
              <p className="mb-2 font-medium">{item.text}</p>
              <button
                className={button}
                onClick={() => player.current?.playSegment(item.current.start, item.current.end, 1)}
              >
                ▶ 현재 {clock(item.current)}
              </button>
              {(Object.keys(options) as Choice[]).map((key) => {
                const p = item[key];
                if (!p && !result.usage.calls) return null;
                if (!p)
                  return (
                    <p className="mt-2 text-xs text-muted-foreground" key={key}>
                      {options[key]} · 일치하는 시각 없음
                    </p>
                  );
                const a = p.start - item.current.start,
                  b = p.end - item.current.end;
                if (key === "original" && !a && !b) return null;
                return (
                  <div key={key} className="mt-2 flex flex-wrap items-center gap-2 text-xs tabular-nums">
                    <button className={button} onClick={() => player.current?.playSegment(p.start, p.end, 1)}>
                      ▶ {options[key]} {clock(p)}
                    </button>
                    <span>
                      {delta(a)} / {delta(b)}
                    </span>
                    <label className="ml-auto flex items-center gap-1 p-2">
                      <input
                        type="checkbox"
                        disabled={!a && !b}
                        checked={choices[item.index] === key}
                        onChange={(e) => choose({ ...choices, [item.index]: e.target.checked ? key : undefined })}
                      />
                      {key === "original" ? "복원" : options[key] + " 선택"}
                    </label>
                  </div>
                );
              })}
            </fieldset>
          ))}
        </>
      )}
    </div>
  );
}
