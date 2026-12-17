import { createClient } from "@/lib/supabase/client";

import type { SentenceResult } from "./progress";

/** A row of `sentence_results`: the latest result of one sentence for the signed-in user. */
export type AccountResult = {
  video_id: string;
  sentence_index: number;
  sentence_text: string;
  correct: boolean;
  missed: number[];
  hint: boolean;
  revealed: boolean;
  updated_at: string;
};

/**
 * Keeps the latest result of a sentence on the signed-in account, so the account's
 * missed-sentence page can list it. Signed-out users keep only device progress.
 * Fire and forget: a failed save must never interrupt practice.
 */
export async function saveAccountResult(videoId: string, index: number, text: string, result: SentenceResult) {
  try {
    const supabase = createClient();
    const { data, error: authError } = await supabase.auth.getClaims();
    if (authError && authError.name !== "AuthSessionMissingError") throw authError;
    if (!data?.claims) return "guest" as const;
    // user_id comes from the column default, auth.uid(); RLS checks it too.
    const { error } = await supabase.from("sentence_results").upsert(
      {
        video_id: videoId,
        sentence_index: index,
        sentence_text: text,
        correct: result.correct,
        missed: result.missed,
        hint: result.hint,
        revealed: result.revealed,
      },
      { onConflict: "user_id,video_id,sentence_index" },
    );
    if (error) throw error;
    return "saved" as const;
  } catch (e) {
    console.warn("Could not save the sentence result to the account.", e);
    return "failed" as const;
  }
}
