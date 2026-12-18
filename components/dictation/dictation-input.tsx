"use client";

import { type RefObject, useLayoutEffect, useRef, useState } from "react";
import { Textarea } from "@/components/ui/textarea";
import { acceptedEdit, liveInput } from "@/lib/practice/grading";
import { cn } from "@/lib/utils";

type Props = {
  inputRef: RefObject<HTMLTextAreaElement | null>;
  answer: string;
  value: string;
  onChange: (text: string) => void;
  onConfirm: () => void;
  blockTypos: boolean;
  onToggle: (enabled: boolean) => void;
};

const layout = "rounded-2xl px-3.5 py-3 text-base leading-6 whitespace-pre-wrap [overflow-wrap:break-word] [font-variant-ligatures:none]";

export function DictationInput({ inputRef, answer, value, onChange, onConfirm, blockTypos, onToggle }: Props) {
  const mirror = useRef<HTMLDivElement>(null);
  const composing = useRef(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<string | null>(null);

  function syncScroll() {
    const field = inputRef.current;
    if (!field || !mirror.current) return;
    mirror.current.scrollTop = field.scrollTop;
    mirror.current.scrollLeft = field.scrollLeft;
  }
  useLayoutEffect(syncScroll, [value, draft, inputRef]);

  function edit(field: HTMLTextAreaElement) {
    const raw = field.value;
    const next = blockTypos ? acceptedEdit(answer, value, raw, field.selectionStart) : null;
    if (next && next.value !== raw) {
      field.value = next.value;
      field.setSelectionRange(next.caret, next.caret);
      setBlocked(next.value);
      onChange(next.value);
    } else {
      setBlocked(null);
      onChange(raw);
    }
  }

  return (
    <>
      <div className="relative">
        <Textarea
          ref={inputRef}
          lang="en"
          rows={2}
          value={draft ?? value}
          onScroll={syncScroll}
          onCompositionStart={() => { composing.current = true; setDraft(value); }}
          onCompositionEnd={e => {
            composing.current = false;
            setDraft(null);
            edit(e.currentTarget);
          }}
          onChange={e => {
            if (composing.current) setDraft(e.currentTarget.value);
            else edit(e.currentTarget);
          }}
          onKeyDown={e => {
            if (e.key === "Enter" && !e.shiftKey && !composing.current && !e.nativeEvent.isComposing && e.keyCode !== 229) {
              e.preventDefault();
              onConfirm();
            }
          }}
          placeholder="들은 문장을 그대로 입력하세요"
          aria-label="들은 문장"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="done"
          className={cn(layout, "min-h-[92px] caret-foreground md:text-base [scrollbar-width:none]",
            draft === null && value && "text-transparent forced-colors:text-foreground")}
        />
        {draft === null && value && (
          <div ref={mirror} lang="en" aria-hidden="true"
            className={cn(layout, "pointer-events-none absolute inset-0 overflow-hidden border border-transparent select-none forced-colors:hidden")}>
            {liveInput(answer, value).map(({text, state}, i) => (
              <span key={i} className={cn(
                state === "correct" && "text-green-700 dark:text-green-400",
                state === "wrong" && "text-red-700 underline decoration-dotted underline-offset-2 dark:text-red-400",
              )}>{text}</span>
            ))}
            {value.endsWith("\n") && <br />}
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-1 px-1 text-sm">
        <label className="flex cursor-pointer items-center gap-2">
          <input type="checkbox" className="size-4 accent-primary" checked={blockTypos}
            onChange={e => { setBlocked(null); onToggle(e.target.checked); inputRef.current?.focus(); }} />
          오타 입력 막기
        </label>
        <span role="status" className="text-xs text-red-700 dark:text-red-400">
          {blockTypos && blocked === value && "틀린 글자는 입력되지 않아요."}
        </span>
      </div>
    </>
  );
}
