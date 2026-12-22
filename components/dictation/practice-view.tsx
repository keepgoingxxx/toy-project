"use client";

import { ChevronLeftIcon, ChevronRightIcon, CircleAlertIcon, EyeIcon, LanguagesIcon, LightbulbIcon, RotateCcwIcon, SkipForwardIcon, Volume2Icon, XIcon } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type PointerEvent, type RefObject, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Slider } from "@/components/ui/slider";
import { DictationInput } from "./dictation-input";
import { Toggle } from "@/components/ui/toggle";
import { SyncReport } from "./sync-report";
import { audioMatch } from "@/lib/practice/audio-match";
import { grade, hintFor, lengthMask, nextWordInput } from "@/lib/practice/grading";
import { type PracticeSentence, sentenceWords } from "@/lib/practice/material";
import { saveAccountResult } from "@/lib/practice/account-results";
import type { PendingClip } from "@/lib/practice/catalog";
import { saveResult, type SentenceCount } from "@/lib/practice/progress";
import type { PracticeVideo } from "@/lib/practice/videos";
import { parseTrim, readTrim, saveTrim, segment, subscribeTrim, type Trim, zeroTrim } from "@/lib/practice/segment";
import { formatDuration } from "@/lib/practice/format-duration";
import { ignoreShortcut } from "@/lib/keyboard";
import { cn } from "@/lib/utils";

import { AnswerFeedback, type Outcome } from "./answer-feedback";
import { BottomBar, PageColumn } from "./page-shell";
import { FAILURE, useClipMaking } from "./use-clip-making";
import { useProgress } from "./use-progress";
import { recordStudy, RepeatControl, repeatCount, useStudyTime } from "./study";
import { type PlayerHandle, YouTubePlayer } from "./youtube-player";

// Playback speeds offered next to "다시 듣기"; key is the shortcut.
const SPEEDS = [
  { rate: 0.75, label: "느리게", key: "X", code: "KeyX" },
  { rate: 1, label: "보통", key: "V", code: "KeyV" },
  { rate: 1.25, label: "빠르게", key: "B", code: "KeyB" },
] as const;
// How far the user may shift every sentence segment, in seconds.
const SYNC_RANGE = 2;

// Buttons used while typing keep the text box focused, so the phone keyboard stays up.
function keepKeyboard(e: PointerEvent) {
  if (document.activeElement instanceof HTMLTextAreaElement) e.preventDefault();
}

/** Where an AI-made video stands: it grows clip by clip while people practice. */
export type Growth = { complete: boolean; madeUntilSec: number; pending: PendingClip | null; signedIn: boolean };

/** Ask for the next clip once the current sentence is this close to the end of what is made. */
const PREFETCH_SEC = 30;

// Shortcut key shown inside a button, only on devices with a mouse (PC).
function Key({ children }: { children: string }) {
  return (
    <kbd aria-hidden className="ml-0.5 hidden rounded border bg-muted px-1 font-sans text-[10px] leading-4 font-medium text-muted-foreground pointer-fine:inline">
      {children}
    </kbd>
  );
}

type StepProps = {
  video: PracticeVideo;
  count: SentenceCount;
  index: number;
  last: boolean;
  onSaveFailed: (index: number) => void;
  review: boolean;
  onDone: (correct: boolean, saved: Promise<void>) => void;
  blockTypos: boolean;
  onToggle: (enabled: boolean) => void;
  focusNextRef: RefObject<number | null>;
  onNext: () => void;
};

/** One sentence: input, hint, grading, and feedback. Remounted for every sentence. */
function SentenceStep({ video, count, index, last, review, onSaveFailed, onDone, blockTypos, onToggle, focusNextRef, onNext }: StepProps) {
  const sentence: PracticeSentence = video.sentences[index];
  const [input, setInput] = useState("");
  const [letterHint, setLetterHint] = useState(false);
  const [wordHelp, setWordHelp] = useState(false);
  const [koShown, setKoShown] = useState(false);
  // Any help counts as a hint in the result.
  const hintUsed = letterHint || wordHelp || koShown;
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const input = inputRef.current;
    const viewport = window.visualViewport;
    if (!input || !viewport || outcome) return;
    const main = input.closest("main");
    function align() {
      if (!input || !viewport || document.activeElement !== input) return;
      const rect = input.getBoundingClientRect();
      const top = viewport.offsetTop + 12;
      const bottom = Math.max(top + rect.height, viewport.offsetTop + viewport.height - 84);
      const delta = rect.top < top ? rect.top - top : Math.max(0, rect.bottom - bottom);
      if (delta) window.scrollBy(0, delta);
    }
    function adjust() {
      if (!input || !viewport || document.activeElement !== input) return;
      if (main) main.style.paddingBottom = Math.max(0, window.innerHeight - viewport.height) + "px";
      align();
    }
    function reset() { main?.style.removeProperty("padding-bottom"); }
    input.addEventListener("focus", adjust);
    input.addEventListener("blur", reset);
    viewport.addEventListener("resize", adjust);
    return () => {
      reset();
      input.removeEventListener("focus", adjust);
      input.removeEventListener("blur", reset);
      viewport.removeEventListener("resize", adjust);
    };
  }, [outcome]);

  // 다음 자막이 늦게 준비돼도 해당 문장의 입력창이 생겼을 때 한 번만 이동한다.
  useEffect(() => {
    if (focusNextRef.current === index) inputRef.current?.focus();
    focusNextRef.current = null;
  }, [focusNextRef, index]);

  const finish = (next: Outcome) => {
    if (outcome) return; // one check per sentence
    setOutcome(next);
    const result =
      next.kind === "graded"
        ? { correct: next.grade.correct, missed: next.grade.missed, hint: hintUsed, revealed: false }
        : { correct: false, missed: [], hint: hintUsed, revealed: true };
    if (!review) saveResult(video.id, count, index, result, sentence.end);
    const saved = saveAccountResult(video.id, index, sentence.text, result).then((status) => {
      if (status === "failed") onSaveFailed(index);
    });
    inputRef.current?.blur();
    onDone(result.correct, saved);
  };
  const confirm = () => {
    if (input.trim()) finish({ kind: "graded", grade: grade(sentence.text, input) });
  };

  // After the check, Enter moves on. The Enter that confirmed was already handled (defaultPrevented), so it cannot skip ahead.
  useEffect(() => {
    if (!outcome) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.shiftKey || ignoreShortcut(e)) return;
      // 단어 뜻과 저장 등 포커스된 버튼은 브라우저의 기본 Enter 동작을 유지한다.
      if (e.target instanceof Element && e.target.closest("button, a[href], summary, [role='button']")) return;
      e.preventDefault();
      onNext();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [outcome, onNext]);

  return (
    <>
      {!outcome && (
        <div className="flex flex-col gap-2">
          {koShown && (
            <p className="flex items-baseline gap-2.5 rounded-2xl bg-muted px-3.5 py-2.5">
              <span className="shrink-0 text-xs text-muted-foreground">해석</span>
              <span className="text-[15px] leading-relaxed">{sentence.ko}</span>
            </p>
          )}
          {!letterHint && (
            <p className="flex items-baseline gap-2.5 px-3.5">
              <span className="shrink-0 text-xs text-muted-foreground">글자 수</span>
              <span lang="en" aria-label={`단어 ${sentenceWords(sentence.text).length}개`} className="font-mono text-[15px] leading-relaxed tracking-[.08em] text-muted-foreground [overflow-wrap:anywhere] [word-spacing:.15em]">
                {lengthMask(sentence.text)}
              </span>
            </p>
          )}
          {letterHint && (
            <p className="flex items-baseline gap-2.5 rounded-2xl bg-muted px-3.5 py-2.5">
              <span className="shrink-0 text-xs text-muted-foreground">힌트</span>
              <span lang="en" className="font-mono text-[15px] leading-relaxed font-medium tracking-[.08em] [overflow-wrap:anywhere] [word-spacing:.15em]">
                {hintFor(sentence.text)}
              </span>
            </p>
          )}
          <DictationInput inputRef={inputRef} answer={sentence.text} value={input}
            onChange={setInput} onConfirm={confirm} blockTypos={blockTypos} onToggle={onToggle} />
          <div className="grid grid-cols-2 gap-1 max-sm:[&_button]:h-10 sm:-mr-2 sm:flex sm:flex-wrap sm:justify-end">
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground"
              disabled={letterHint}
              onPointerDown={keepKeyboard}
              onClick={() => setLetterHint(true)}
            >
              <LightbulbIcon data-icon="inline-start" />
              힌트
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground"
              disabled={koShown}
              onPointerDown={keepKeyboard}
              onClick={() => setKoShown(true)}
            >
              <LanguagesIcon data-icon="inline-start" />
              한글 해석
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground"
              onPointerDown={keepKeyboard}
              onClick={() => {
                setWordHelp(true);
                setInput((current) => nextWordInput(sentence.text, current));
              }}
            >
              <SkipForwardIcon data-icon="inline-start" />
              다음 단어
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground"
              onPointerDown={keepKeyboard}
              onClick={() => finish({ kind: "revealed" })}
            >
              <EyeIcon data-icon="inline-start" />
              정답 보기
            </Button>
          </div>
        </div>
      )}

      {outcome && (
        <AnswerFeedback
          videoId={video.id}
          index={index}
          sentence={sentence}
          outcome={outcome}
          hintUsed={hintUsed}
          selected={selected}
          onSelect={setSelected}
        />
      )}

      <BottomBar>
        {outcome ? (
          <Button size="lg" className="flex-1" onClick={onNext} aria-keyshortcuts="Enter">
            {last ? review ? "복습 마치기" : "결과 보기" : "다음 문장"}
          </Button>
        ) : (
          <Button size="lg" className="flex-1" disabled={!input.trim()} onClick={confirm}>
            확인
          </Button>
        )}
      </BottomBar>
    </>
  );
}

type PracticeProps = { video: PracticeVideo; growth?: Growth; user?: string };

export function PracticeView(props: PracticeProps) {
  const query = useSearchParams();
  const review = [...new Set((query.get("review") ?? "").split(",").slice(0, 50)
    .filter(value => /^\d+$/.test(value)).map(Number).filter(i => i < props.video.sentences.length))];
  return <PracticeSession key={props.video.id + ":" + review.join(",")} {...props} review={review} />;
}

function PracticeSession({ video, growth, user = "guest", review }: PracticeProps & { review: number[] }) {
  const router = useRouter();
  const n = video.sentences.length;
  // AI-made videos keep their progress as sentences are added (see SentenceCount),
  // and have no final count until every clip is made.
  const count = growth ? null : n;
  const total = growth && !growth.complete ? Infinity : n;
  const progress = useProgress(video.id, count);
  const [index, setIndex] = useState<number | null>(null);
  const [blockTypos, setBlockTypos] = useState(() => {
    try { return localStorage.getItem("dictation:block-typos") === "1"; }
    catch { return false; }
  });
  const focusNextRef = useRef<number | null>(null);
  const reviewing = review.length > 0;
  const position = reviewing ? review.indexOf(index ?? review[0]) : (index ?? 0);
  const previous = reviewing ? review[position - 1] : position - 1;
  const following = reviewing ? review[position + 1] : position + 1;
  const saves = useRef<Promise<void>[]>([]);
  const [rate, setRate] = useState<number>(1);
  // Moves every segment earlier (-) or later (+) when the captions run off the audio.
  const syncKey = `dictation-sync:${user}:${video.id}`;
  const saved = parseTrim(useSyncExternalStore(subscribeTrim, () => readTrim(syncKey), () => null));
  const [preview, setPreview] = useState<number | null>(null);
  const sync = preview ?? saved.start / 10;
  const [playing, setPlaying] = useState(false);
  const [failedSave, setFailedSave] = useState<number | null>(null);
  const [blocked, setBlocked] = useState(false);
  const player = useRef<PlayerHandle>(null);
  const resultPath = reviewing ? "/missed" : `/videos/${video.id}/result`;

  // `?s=<index>` (from the missed-sentence page) opens that sentence directly.
  const startParam = useSearchParams().get("s");
  const start = reviewing ? review[0] : startParam !== null && /^\d+$/.test(startParam) && Number(startParam) < n ? Number(startParam) : null;

  // Start from the saved next sentence once this device's progress is read.
  // Past the made sentences of a growing video, it waits there for the next clip.
  if (index === null && progress && (start ?? progress.pos) < total) setIndex(Math.min(start ?? progress.pos, n));
  useEffect(() => {
    if (index === null && progress && start === null && progress.pos >= total) router.replace(resultPath);
  }, [index, progress, start, total, router, resultPath]);

  // The sentence at `index` may not exist yet while the next clip is made.
  const waiting = index !== null && index >= n;
  // The last clips had no speech: the video is finished where the user already is.
  useEffect(() => {
    if (waiting && total === n) router.replace(resultPath);
  }, [waiting, total, n, router, resultPath]);
  const current = index === null ? undefined : video.sentences[index];
  const madeUntil = growth?.madeUntilSec ?? video.durationSec;
  useStudyTime(user, !!current);
  const nearEnd = waiting || (current !== undefined && madeUntil - current.start <= PREFETCH_SEC);
  const clip = useClipMaking(video.id, growth?.pending ?? null, growth?.signedIn ?? false, !reviewing && Boolean(growth) && nearEnd);

  const trimKey = `dictation-trim:${video.id}:${index}:${current?.start}:${current?.end}`;
  const trim = parseTrim(useSyncExternalStore(subscribeTrim, () => readTrim(trimKey), () => null));

  const play = (i: number, shift = sync, correction = trim) => {
    const s = video.sentences[i];
    if (!s) return;
    const { start, end } = segment(video, i, shift, correction);
    player.current?.playSegment(start, end, rate, repeatCount());
  };

  const commitSync = (value: number) => {
    const tenths = Math.round(value * 10);
    saveTrim(syncKey, { start: tenths, end: tenths });
    setPreview(null);
    if (index !== null) play(index, tenths / 10);
  };
  const suggestion = index !== null ? audioMatch(video, index) : null;
  const suggested = suggestion && index !== null ? segment(video, index, sync, suggestion) : null;
  const bounds = current && index !== null ? segment(video, index, sync, trim) : null;

  const adjust = (value: Trim) => {
    if (index === null || !current) return;
    saveTrim(trimKey, value);
    play(index, sync, value);
  };

  // A new sentence plays its segment by itself, including one that arrives while waiting.
  useEffect(() => {
    if (index === null || waiting) { player.current?.stop(); return; }
    play(index);
    // Only a sentence change replays; changing speed or sync applies to the next play.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, waiting]);

  const moveAndFocus = (target: number) => {
    focusNextRef.current = target;
    setIndex(target);
  };

  const next = () => {
    if (index === null) return;
    if (following < total) {
      moveAndFocus(following);
    } else {
      player.current?.stop();
      if (reviewing) void Promise.all(saves.current).then(() => router.push(resultPath));
      else router.push(resultPath);
    }
  };

  // PC shortcuts. Plain R/X/C would type into the answer box, so while typing they need Alt.
  // Chrome keeps Ctrl+N for a new window, so Alt+N/Alt+P work everywhere as well.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || index === null || e.target instanceof HTMLSelectElement) return;
      const typing = e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement;
      const ctrl = e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey;
      const alt = e.altKey && !e.ctrlKey && !e.metaKey;
      const plain = !typing && !e.ctrlKey && !e.altKey && !e.metaKey;
      let handled = true;
      if ((ctrl || alt) && e.code === "KeyN") {
        if (following < n) moveAndFocus(following);
      } else if ((ctrl || alt) && e.code === "KeyP") {
        if (position > 0) moveAndFocus(previous);
      } else if ((plain || alt) && e.code === "KeyR") play(index);
      else if (plain || alt) {
        const speed = SPEEDS.find((sp) => sp.code === e.code);
        if (speed) setRate(speed.rate);
        else handled = false;
      } else handled = false;
      if (handled) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const shown = index ?? 0;
  const pos = progress?.pos ?? 0;
  const timed = total === Infinity;
  const done = reviewing ? (position + 1) / review.length : timed ? (current?.start ?? madeUntil) / video.durationSec : pos / n;

  return (
    <PageColumn>
      <div className="-ml-2 flex items-center gap-2.5">
        <Link
          href={reviewing ? "/missed" : `/videos/${video.id}`}
          aria-label="연습 나가기"
          className={buttonVariants({ variant: "ghost", size: "icon" })}
        >
          <XIcon />
        </Link>
        <Progress value={Math.min(done, 1) * 100} aria-label="연습 진행" className="flex-1 [&_[data-slot=progress-track]]:h-1.5" />
        <div className="-mr-2 flex items-center">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="이전 문장으로"
            title="이전 문장 (Ctrl+P · Alt+P)"
            disabled={index === null || position === 0}
            onClick={() => index !== null && setIndex(previous)}
          >
            <ChevronLeftIcon />
          </Button>
          <span className="min-w-14 text-center text-[13px] text-muted-foreground tabular-nums">
            {reviewing ? `오답 ${position + 1} / ${review.length}` : timed ? `${shown + 1}번째` : `${shown + 1} / ${n}`}
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="다음 문장으로"
            title="다음 문장 (Ctrl+N · Alt+N)"
            disabled={index === null || !(following < n)}
            onClick={() => index !== null && setIndex(following)}
          >
            <ChevronRightIcon />
          </Button>
        </div>
      </div>

      <YouTubePlayer
        ref={player}
        videoId={video.id}
        className="practice-player sticky top-0 z-20 [main:has(textarea:focus)_&]:relative"
        onSegmentPlayingChange={setPlaying}
        onBlocked={() => setBlocked(true)}
        onPlay={() => setBlocked(false)}
      />

      {failedSave !== null && (
        <Alert role="alert">
          <CircleAlertIcon />
          <AlertTitle>{failedSave + 1}번 문장 결과를 계정에 저장하지 못했어요.</AlertTitle>
          <AlertDescription>
            이 화면에서는 계속 연습할 수 있어요. 로그인과 연결 상태를 확인한 뒤 해당 문장을 다시 풀어 주세요.
            <Button variant="outline" size="sm" onClick={() => setFailedSave(null)}>닫기</Button>
          </AlertDescription>
        </Alert>
      )}

      {blocked && (
        <Alert role="status">
          <CircleAlertIcon />
          <AlertTitle>영상을 한 번 직접 눌러 재생해 주세요</AlertTitle>
          <AlertDescription>
            휴대폰 브라우저는 첫 재생을 직접 눌러야 시작해요. 그다음부터는 다시 듣기가 바로 됩니다.
          </AlertDescription>
        </Alert>
      )}

      {/* 모바일 브라우저의 동영상 도구가 표시되는 오른쪽 아래를 비워 둔다. */}
      <div className="flex flex-wrap items-center gap-2 max-sm:pt-1">
        <Button
          variant="outline"
          className={cn(
            "min-w-28 max-sm:h-10 max-sm:min-w-0 max-sm:px-2 max-sm:[&_kbd]:hidden",
            playing && "border-primary/35 text-correct [&_svg]:animate-pulse",
          )}
          disabled={!current}
          title="다시 듣기 (R · 입력 중에는 Alt+R)"
          onPointerDown={keepKeyboard}
          onClick={() => index !== null && play(index)}
        >
          {playing ? <Volume2Icon data-icon="inline-start" /> : <RotateCcwIcon data-icon="inline-start" />}
          {playing ? "듣는 중" : "다시 듣기"}
          <Key>R</Key>
        </Button>
        <div role="group" aria-label="재생 속도" className="flex gap-1 max-sm:order-last max-sm:grid max-sm:w-full max-sm:grid-cols-3 max-sm:gap-2 max-sm:[&_kbd]:hidden">
          {SPEEDS.map((sp) => (
            <Toggle
              key={sp.rate}
              variant="outline"
              pressed={rate === sp.rate}
              onPressedChange={() => setRate(sp.rate)}
              title={`${sp.label} ${sp.key} (입력 중에는 Alt+${sp.key})`}
              onPointerDown={keepKeyboard}
              className="aria-pressed:border-primary/45 aria-pressed:bg-primary/12 max-sm:h-10 max-sm:px-1"
            >
              {sp.label}
              <Key>{sp.key}</Key>
            </Toggle>
          ))}
        </div>
        <RepeatControl />
      </div>

      <div className="flex items-center gap-3">
        <span className="shrink-0 text-xs text-muted-foreground">싱크</span>
        <Slider
          aria-label="싱크 조절"
          disabled={!current}
          min={-SYNC_RANGE}
          max={SYNC_RANGE}
          step={0.1}
          value={sync}
          onValueChange={(v) => setPreview(Math.round((v as number) * 10) / 10)}
          onValueCommitted={(v) => commitSync(v as number)}
          onPointerDown={keepKeyboard}
          className="flex-1"
        />
        <button
          type="button"
          onPointerDown={keepKeyboard}
          onClick={() => commitSync(0)}
          disabled={sync === 0}
          aria-label="싱크 되돌리기"
          className="min-w-14 shrink-0 text-right text-[13px] text-muted-foreground tabular-nums disabled:cursor-default"
        >
          {sync > 0 ? "+" : ""}
          {sync.toFixed(1)}초
        </button>
      </div>
      {current && (
        <details className="-mt-2 text-sm">
          <summary className="cursor-pointer text-muted-foreground">
            이 문장만 미세 조정{trim.start || trim.end ? " · 보정 중" : suggestion ? " · 음성 비교 가능" : ""}
          </summary>
          <p className="my-2 text-xs text-muted-foreground">위 싱크는 영상 전체에, 아래 보정은 이 문장에만 적용돼요. 둘 다 이 기기에 저장돼요.</p>
          {bounds && <p className="mb-2 text-xs tabular-nums">재생 구간 {bounds.start.toFixed(2)}초 ~ {bounds.end.toFixed(2)}초</p>}
          {suggestion && suggested && index !== null && (
            <div className="mb-2 grid gap-2 rounded-xl bg-muted p-3">
              <p className="text-xs tabular-nums">
                TED 음성 기준 후보 {suggested.start.toFixed(2)}초 ~ {suggested.end.toFixed(2)}초
                · 유튜브와 편집이 다를 수 있어요. 들어 보고 선택하세요.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => play(index, sync, zeroTrim)}>원래 구간 듣기</Button>
                <Button type="button" size="sm" variant="outline" onClick={() => play(index, sync, suggestion)}>후보 듣기</Button>
                <Button type="button" size="sm" disabled={trim.start === suggestion.start && trim.end === suggestion.end}
                  onClick={() => adjust(suggestion)}>이 문장에 적용</Button>
              </div>
            </div>
          )}
          {(["start", "end"] as const).map((edge) => {
            const label = edge === "start" ? "시작" : "끝";
            return (
              <div key={edge} className="flex items-center gap-2 py-1">
                <span className="flex-1 tabular-nums">{label} {trim[edge] > 0 ? "+" : ""}{(trim[edge] / 10).toFixed(1)}초</span>
                {[-1, 1].map((step) => (
                  <Button key={step} type="button" variant="outline" size="sm" onPointerDown={keepKeyboard}
                    disabled={Math.abs(trim[edge] + step) > 20}
                    aria-label={label + (step < 0 ? " 0.1초 앞당기기" : " 0.1초 늦추기")}
                    onClick={() => adjust({ ...trim, [edge]: trim[edge] + step })}>
                    {step < 0 ? "앞당기기" : "늦추기"}
                  </Button>
                ))}
              </div>
            );
          })}
          <Button type="button" variant="ghost" size="sm" disabled={!trim.start && !trim.end}
            onClick={() => adjust(zeroTrim)}>이 문장 보정 초기화</Button>
        </details>
      )}

      {current && index !== null && (
        <SyncReport key={JSON.stringify([user,trimKey,current.text])} video={video} index={index}
          sync={sync} trim={trim} signedIn={user !== "guest"} apply={adjust}
          listen={(value) => play(index,sync,value)} />
      )}

      {waiting && growth ? (
        <NextClipStatus videoId={video.id} growth={growth} clip={clip} />
      ) : (
        index !== null && (
          <SentenceStep
            key={index}
            video={video}
            count={count}
            index={index}
            review={reviewing}
            last={!(following < total)}
            onSaveFailed={setFailedSave}
            onDone={(correct, saved) => {
              player.current?.stop();
              recordStudy(user, 0, correct);
              if (reviewing) saves.current.push(saved);
            }}
            blockTypos={blockTypos}
            onToggle={(enabled) => {
              setBlockTypos(enabled);
              try { localStorage.setItem("dictation:block-typos", enabled ? "1" : "0"); }
              catch { /* 저장이 차단된 환경에서는 이번 연습에만 적용한다. */ }
            }}
            focusNextRef={focusNextRef}
            onNext={next}
          />
        )
      )}
    </PageColumn>
  );
}

/** Shown in place of the input while the next sentence of a growing video is not made yet. */
function NextClipStatus({ videoId, growth, clip }: { videoId: string; growth: Growth; clip: ReturnType<typeof useClipMaking> }) {
  const { pending, signedIn } = growth;
  const failed = clip.failed || pending?.status === "failed";
  const needsLogin = clip.login || (!signedIn && (clip.failed || pending?.status !== "making"));

  return (
    <>
      <div className="flex flex-col gap-1 rounded-3xl bg-card p-4 shadow-xs ring-1 ring-foreground/8" aria-live="polite" role={failed ? "alert" : undefined}>
        <span className="text-[15px] font-semibold">
          {failed ? "다음 문장을 준비하지 못했어요" : needsLogin ? "여기까지 준비된 문장을 모두 연습했어요" : "다음 문장을 준비하고 있어요"}
        </span>
        <span className="text-[13px] text-muted-foreground">
          {needsLogin
            ? "로그인하면 다음 문장을 이어서 준비할 수 있어요."
            : failed
              ? FAILURE[pending?.failure ?? "error"]
              : `영상 ${formatDuration(growth.madeUntilSec)}까지 연습했어요. 이어지는 문장이 곧 준비돼요.`}
        </span>
      </div>
      <BottomBar>
        {needsLogin ? (
          <Link
            href={`/auth/login?next=${encodeURIComponent(`/videos/${videoId}/practice`)}`}
            className={cn(buttonVariants({ size: "lg" }), "flex-1")}
          >
            로그인
          </Link>
        ) : failed ? (
          <Button
            size="lg"
            className="flex-1"
            disabled={clip.retrying}
            onClick={clip.retry}
          >
            <RotateCcwIcon data-icon="inline-start" />
            다시 시도
          </Button>
        ) : null}
      </BottomBar>
    </>
  );
}
