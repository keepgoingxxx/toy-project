"use client";

import { BookmarkCheckIcon, BookmarkPlusIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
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
      if (saved === null) setState({ key, saved: await addSavedWord(entry) });
      else {
        await removeSavedWord(saved);
        setState({ key, saved: null });
      }
    } catch (e) {
      console.warn("Could not update the word list.", e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      variant={saved === null ? "outline" : "secondary"}
      size="xs"
      aria-pressed={saved !== null}
      disabled={busy}
      onClick={toggle}
      className={cn(saved === null && "bg-background", className)}
    >
      {saved === null ? <BookmarkPlusIcon data-icon="inline-start" /> : <BookmarkCheckIcon data-icon="inline-start" />}
      {saved === null ? "단어장에 추가" : "단어장에 추가됨"}
    </Button>
  );
}
