"use client";

import { Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { removeSavedWord } from "@/lib/practice/saved-words";

export function RemoveWordButton({ id, word }: { id: number; word: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const remove = async () => {
    setBusy(true);
    try {
      await removeSavedWord(id);
      // The list is rendered on the server, so refresh it.
      router.refresh();
    } catch (e) {
      console.warn("Could not remove the word.", e);
      setBusy(false);
    }
  };

  return (
    <Button variant="ghost" size="icon-sm" aria-label={`${word} 단어장에서 삭제`} disabled={busy} onClick={remove}>
      <Trash2Icon />
    </Button>
  );
}
