"use client";

import { BookmarkCheckIcon, BookmarkPlusIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { ignoreShortcut } from "@/lib/keyboard";
import { addSavedWord, findSavedWord, type NewSavedWord, removeSavedWord } from "@/lib/practice/saved-words";
import { cn } from "@/lib/utils";

type State = { key: string; saved: number | null | "signed-out" | "error" };

/** Adds the selected word to the signed-in user's word list, or removes it when it is already there. */
export function SaveWordButton({ entry, className }: { entry: NewSavedWord; className?: string }) {
  const key = `${entry.video_id}:${entry.sentence_index}:${entry.word}`;
  const [state, setState] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    findSavedWord(entry.video_id, entry.sentence_index, entry.word).then(
      (saved) => live && setState({ key, saved }),
      () => live && setState({ key, saved: "error" }),
    );
    return () => {
      live = false;
    };
  }, [key, entry.video_id, entry.sentence_index, entry.word]);

  // Until this word's own lookup returns, show nothing rather than the previous word's state.
  const saved = state?.key === key ? state.saved : undefined;

  // `c` presses the toggle button (not the signed-out link); a disabled button ignores the click.
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // `code` keeps the key working while a Korean keyboard layout is active.
      if (e.code !== "KeyC" || e.shiftKey || ignoreShortcut(e) || !button.current) return;
      e.preventDefault();
      button.current.click();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  if (saved === undefined || saved === "error") return null;

  if (saved === "signed-out") {
    const next = `/videos/${entry.video_id}/practice?s=${entry.sentence_index}`;
    return (
      <Link
        href={`/auth/login?next=${encodeURIComponent(next)}`}
        className={cn(buttonVariants({ variant: "outline", size: "xs" }), "bg-background", className)}
      >
        <BookmarkPlusIcon data-icon="inline-start" />
        로그인하고 단어장에 추가
      </Link>
    );
  }

  const toggle = async () => {
    setBusy(true);
    try {
      const next = saved === null ? await addSavedWord(entry) : null;
      if (saved !== null) await removeSavedWord(saved);
      // A different word may have finished loading while this request was in flight.
      setState((current) => current?.key === key ? { key, saved: next } : current);
    } catch (e) {
      console.warn("Could not update the word list.", e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      ref={button}
      variant={saved === null ? "outline" : "secondary"}
      size="xs"
      aria-pressed={saved !== null}
      disabled={busy}
      onClick={toggle}
      aria-keyshortcuts="C"
      className={cn(saved === null && "bg-background", className)}
    >
      {saved === null ? <BookmarkPlusIcon data-icon="inline-start" /> : <BookmarkCheckIcon data-icon="inline-start" />}
      {saved === null ? "단어장에 추가" : "단어장에 추가됨"}
      <Kbd className="max-md:hidden">C</Kbd>
    </Button>
  );
}
