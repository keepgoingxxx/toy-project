"use client";

import { ChevronLeftIcon, ChevronRightIcon, CircleAlertIcon, EyeIcon, LanguagesIcon, LightbulbIcon, RotateCcwIcon, SkipForwardIcon, Volume2Icon, XIcon } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type PointerEvent, useEffect, useRef, useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Slider } from "@/components/ui/slider";
import { Textarea } from "@/components/ui/textarea";
import { Toggle } from "@/components/ui/toggle";
import { grade, hintFor, lengthMask, nextWordInput } from "@/lib/practice/grading";
import { type PracticeSentence, sentenceWords } from "@/lib/practice/material";
import { saveAccountResult } from "@/lib/practice/account-results";
import { saveResult } from "@/lib/practice/progress";
import { ignoreShortcut } from "@/lib/keyboard";
import type { PracticeVideo } from "@/lib/practice/videos";
import { cn } from "@/lib/utils";

import { AnswerFeedback, type Outcome } from "./answer-feedback";
import { BottomBar, PageColumn } from "./page-shell";
import { useProgress } from "./use-progress";
import { type PlayerHandle, YouTubePlayer } from "./youtube-player";

const SLOW_RATE = 0.75;
// How far the user may shift every sentence segment, in seconds.
const SYNC_RANGE = 2;

// Buttons used while typing keep the text box focused, so the phone keyboard stays up.
function keepKeyboard(e: PointerEvent) {
  if (document.activeElement instanceof HTMLTextAreaElement) e.preventDefault();
}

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
  index: number;
  onDone: () => void;
  onNext: () => void;
};

/** One sentence: input, hint, grading, and feedback. Remounted for every sentence. */
function SentenceStep({ video, index, onDone, onNext }: StepProps) {
  const sentence: PracticeSentence = video.sentences[index];
  const last = index === video.sentences.length - 1;
  const [input, setInput] = useState("");
  const [letterHint, setLetterHint] = useState(false);
  const [wordHelp, setWordHelp] = useState(false);
  const [koShown, setKoShown] = useState(false);
  // Any help counts as a hint in the result.
  const hintUsed = letterHint || wordHelp || koShown;
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const finish = (next: Outcome) => {
    if (outcome) return; // one check per sentence
    setOutcome(next);
    const result =
      next.kind === "graded"
        ? { correct: next.grade.correct, missed: next.grade.missed, hint: hintUsed, revealed: false }
        : { correct: false, missed: [], hint: hintUsed, revealed: true };
    saveResult(video.id, video.sentences.length, index, result);
    void saveAccountResult(video.id, index, sentence.text, result);
    inputRef.current?.blur();
    onDone();
  };
  const confirm = () => {
    if (input.trim()) finish({ kind: "graded", grade: grade(sentence.text, input) });
  };

  // After the check, Enter moves on. The Enter that confirmed was already handled (defaultPrevented), so it cannot skip ahead.
  useEffect(() => {
    if (!outcome) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.shiftKey || ignoreShortcut(e)) return;
      e.preventDefault(); // a focused word or button would otherwise also be clicked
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
          <Textarea
            ref={inputRef}
            lang="en"
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              // Enter confirms; Enter that commits a Korean IME composition does not.
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                e.preventDefault();
                confirm();
              }
            }}
            placeholder="들은 문장을 그대로 입력하세요"
            aria-label="들은 문장"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="done"
            className="min-h-[92px] rounded-2xl px-3.5 text-base md:text-base"
          />
          <div className="-mr-2 flex flex-wrap justify-end gap-0.5">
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
            {last ? "결과 보기" : "다음 문장"}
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

export function PracticeView({ video }: { video: PracticeVideo }) {
  const router = useRouter();
  const n = video.sentences.length;
  const progress = useProgress(video.id, n);
  const [index, setIndex] = useState<number | null>(null);
  const [slow, setSlow] = useState(false);
  // Moves every segment earlier (-) or later (+) when the captions run off the audio.
  const [sync, setSync] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const player = useRef<PlayerHandle>(null);
  const resultPath = `/videos/${video.id}/result`;

  // `?s=<index>` (from the missed-sentence page) opens that sentence directly.
  const startParam = useSearchParams().get("s");
  const start = startParam !== null && /^\d+$/.test(startParam) && Number(startParam) < n ? Number(startParam) : null;

  // Start from the saved next sentence once this device's progress is read.
  if (index === null && progress && (start ?? progress.pos) < n) setIndex(start ?? progress.pos);
  useEffect(() => {
    if (index === null && progress && start === null && progress.pos >= n) router.replace(resultPath);
  }, [index, progress, start, n, router, resultPath]);

  const rate = slow ? SLOW_RATE : 1;
  const play = (i: number, shift = sync) => {
    const s = video.sentences[i];
    player.current?.playSegment(Math.max(0, s.start + shift), s.end + shift, rate);
  };

  // A new sentence plays its segment once by itself.
  useEffect(() => {
    if (index === null) return;
    play(index);
    // Only a sentence change replays; toggling slow or sync applies to the next play.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  const next = () => {
    if (index === null) return;
    if (index < n - 1) setIndex(index + 1);
    else {
      player.current?.stop();
      router.push(resultPath);
    }
  };

  // PC shortcuts. Plain R/X/C would type into the answer box, so while typing they need Alt.
  // Chrome keeps Ctrl+N for a new window, so Alt+N/Alt+P work everywhere as well.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || index === null) return;
      const typing = e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement;
      const ctrl = e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey;
      const alt = e.altKey && !e.ctrlKey && !e.metaKey;
      const plain = !typing && !e.ctrlKey && !e.altKey && !e.metaKey;
      let handled = true;
      if ((ctrl || alt) && e.code === "KeyN") {
        if (index < n - 1) setIndex(index + 1);
      } else if ((ctrl || alt) && e.code === "KeyP") {
        if (index > 0) setIndex(index - 1);
      } else if ((plain || alt) && e.code === "KeyR") play(index);
      else if ((plain || alt) && e.code === "KeyX") setSlow(true);
      else if ((plain || alt) && e.code === "KeyV") setSlow(false);
      else handled = false;
      if (handled) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const shown = index ?? 0;
  const pos = progress?.pos ?? 0;

  return (
    <PageColumn>
      <div className="-ml-2 flex items-center gap-2.5">
        <Link
          href={`/videos/${video.id}`}
          aria-label="연습 나가기"
          className={buttonVariants({ variant: "ghost", size: "icon" })}
        >
          <XIcon />
        </Link>
        <Progress value={(pos / n) * 100} aria-label="연습 진행" className="flex-1 [&_[data-slot=progress-track]]:h-1.5" />
        <div className="-mr-2 flex items-center">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="이전 문장으로"
            title="이전 문장 (Ctrl+P · Alt+P)"
            disabled={index === null || index === 0}
            onClick={() => index !== null && setIndex(index - 1)}
          >
            <ChevronLeftIcon />
          </Button>
          <span className="min-w-14 text-center text-[13px] text-muted-foreground tabular-nums">
            {shown + 1} / {n}
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="다음 문장으로"
            title="다음 문장 (Ctrl+N · Alt+N)"
            disabled={index === null || index >= n - 1}
            onClick={() => index !== null && setIndex(index + 1)}
          >
            <ChevronRightIcon />
          </Button>
        </div>
      </div>

      <YouTubePlayer
        ref={player}
        videoId={video.id}
        className="sticky top-0 z-20"
        onSegmentPlayingChange={setPlaying}
        onBlocked={() => setBlocked(true)}
        onPlay={() => setBlocked(false)}
      />

      {blocked && (
        <Alert role="status">
          <CircleAlertIcon />
          <AlertTitle>영상을 한 번 직접 눌러 재생해 주세요</AlertTitle>
          <AlertDescription>
            휴대폰 브라우저는 첫 재생을 직접 눌러야 시작해요. 그다음부터는 다시 듣기가 바로 됩니다.
          </AlertDescription>
        </Alert>
      )}

      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          className={cn(
            "min-w-28",
            playing && "border-primary/35 text-correct [&_svg]:animate-pulse",
          )}
          title="다시 듣기 (R · 입력 중에는 Alt+R)"
          onPointerDown={keepKeyboard}
          onClick={() => index !== null && play(index)}
        >
          {playing ? <Volume2Icon data-icon="inline-start" /> : <RotateCcwIcon data-icon="inline-start" />}
          {playing ? "듣는 중" : "다시 듣기"}
          <Key>R</Key>
        </Button>
        <Toggle
          variant="outline"
          pressed={slow}
          onPressedChange={setSlow}
          title="느리게 X · 보통 속도 V (입력 중에는 Alt+X, Alt+V)"
          onPointerDown={keepKeyboard}
          className="aria-pressed:border-primary/45 aria-pressed:bg-primary/12"
        >
          느리게
          <Key>X</Key>
        </Toggle>
      </div>

      <div className="flex items-center gap-3">
        <span className="shrink-0 text-xs text-muted-foreground">싱크</span>
        <Slider
          aria-label="싱크 조절"
          min={-SYNC_RANGE}
          max={SYNC_RANGE}
          step={0.1}
          value={sync}
          onValueChange={(v) => setSync(Math.round((v as number) * 10) / 10)}
          onValueCommitted={(v) => index !== null && play(index, Math.round((v as number) * 10) / 10)}
          onPointerDown={keepKeyboard}
          className="flex-1"
        />
        <button
          type="button"
          onPointerDown={keepKeyboard}
          onClick={() => setSync(0)}
          disabled={sync === 0}
          aria-label="싱크 되돌리기"
          className="min-w-14 shrink-0 text-right text-[13px] text-muted-foreground tabular-nums disabled:cursor-default"
        >
          {sync > 0 ? "+" : ""}
          {sync.toFixed(1)}초
        </button>
      </div>
      <p className="-mt-2 text-xs text-muted-foreground">문장 앞이 잘리면 왼쪽, 끝이 잘리거나 앞 문장이 섞이면 오른쪽으로 옮기세요.</p>

      {index !== null && (
        <SentenceStep
          key={index}
          video={video}
          index={index}
          onDone={() => player.current?.stop()}
          onNext={next}
        />
      )}
    </PageColumn>
  );
}
