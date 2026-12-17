"use client";

import { CircleCheckIcon, CircleXIcon, EyeIcon } from "lucide-react";
import { Fragment } from "react";

import { Badge } from "@/components/ui/badge";
import type { Grade } from "@/lib/practice/grading";
import { meaningAt, type PracticeSentence, selectionFor, sentenceWords, wordParts } from "@/lib/practice/material";
import { cn } from "@/lib/utils";

import { SaveWordButton } from "./save-word-button";

export type Outcome = { kind: "graded"; grade: Grade } | { kind: "revealed" };

type Props = {
  videoId: string;
  /** Position of the sentence in the video, for the word list. */
  index: number;
  sentence: PracticeSentence;
  outcome: Outcome;
  hintUsed: boolean;
  selected: number | null;
  onSelect: (index: number | null) => void;
};

function AnswerWords({ sentence, missed, selected, onSelect }: Pick<Props, "sentence" | "selected" | "onSelect"> & { missed: number[] }) {
  const missedWords = new Set(missed);
  const chosen = new Set(selected === null ? [] : selectionFor(sentence.meanings, selected));
  return (
    <p lang="en" className="text-base leading-[1.7]">
      {sentenceWords(sentence.text).map((word, i) => {
        const [lead, core, tail] = wordParts(word);
        return (
          <Fragment key={i}>
            {i > 0 && " "}
            {lead}
            <button
              type="button"
              aria-pressed={chosen.has(i)}
              onClick={() => onSelect(chosen.has(i) ? null : i)}
              className={cn(
                "-mx-0.5 rounded px-0.5 underline decoration-foreground/35 decoration-dotted decoration-[1.5px] underline-offset-[5px] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                missedWords.has(i) && "missed-word no-underline",
                chosen.has(i) && "bg-foreground/12 no-underline",
              )}
            >
              {core}
            </button>
            {tail}
          </Fragment>
        );
      })}
    </p>
  );
}

export function AnswerFeedback({ videoId, index, sentence, outcome, hintUsed, selected, onSelect }: Props) {
  const meaning = selected === null ? null : meaningAt(sentence.text, sentence.meanings, selected);
  const wrong = new Set(outcome.kind === "graded" ? outcome.grade.wrong : []);
  const right = outcome.kind === "graded" && outcome.grade.correct;

  return (
    <div role="status" className="flex flex-col gap-2.5 rounded-3xl bg-card p-4 shadow-xs ring-1 ring-foreground/8">
      <div className="flex items-center gap-2 text-base font-semibold">
        {outcome.kind === "revealed" ? (
          <>
            <EyeIcon className="size-5 text-muted-foreground" aria-hidden />
            정답을 확인했어요
          </>
        ) : right ? (
          <>
            <CircleCheckIcon className="size-5 text-correct" aria-hidden />
            정답이에요
            {hintUsed && (
              <Badge variant="outline" className="ml-1 bg-background text-[11px] text-muted-foreground">
                힌트 사용
              </Badge>
            )}
          </>
        ) : (
          <>
            <CircleXIcon className="size-5 text-destructive" aria-hidden />
            아쉬워요
          </>
        )}
      </div>

      {outcome.kind === "graded" && !right ? (
        <>
          <div className="flex flex-col gap-0.5">
            <p className="text-xs text-muted-foreground">내 답</p>
            <p lang="en" className="text-[15px] leading-normal">
              {outcome.grade.shown.map((word, j) => (
                <Fragment key={j}>
                  {j > 0 && " "}
                  {wrong.has(j) ? (
                    <s className="text-destructive decoration-[1.5px]">{word}</s>
                  ) : (
                    word
                  )}
                </Fragment>
              ))}
            </p>
          </div>
          <div className="flex flex-col gap-0.5">
            <p className="text-xs text-muted-foreground">정답</p>
            <AnswerWords sentence={sentence} missed={outcome.grade.missed} selected={selected} onSelect={onSelect} />
          </div>
        </>
      ) : (
        <AnswerWords sentence={sentence} missed={[]} selected={selected} onSelect={onSelect} />
      )}

      {meaning ? (
        <p aria-live="polite" className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 border-t pt-2.5 text-[15px]">
          <b className="font-semibold">{meaning.label}</b>
          {meaning.meaning ? (
            <>
              <span>{meaning.meaning}</span>
              <SaveWordButton
                className="ml-auto self-center"
                entry={{
                  word: meaning.label,
                  meaning: meaning.meaning,
                  video_id: videoId,
                  sentence_index: index,
                  sentence_text: sentence.text,
                  sentence_ko: sentence.ko,
                }}
              />
            </>
          ) : (
            <span className="text-muted-foreground">뜻을 준비하지 못했어요</span>
          )}
        </p>
      ) : (
        <p className="border-t pt-2.5 text-[13px] text-muted-foreground">단어를 누르면 이 문장에서의 뜻을 볼 수 있어요</p>
      )}
    </div>
  );
}
