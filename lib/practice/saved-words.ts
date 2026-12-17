import { createClient } from "@/lib/supabase/client";

/** A row of `saved_words`: a word or phrase the signed-in user added to their word list. */
export type SavedWord = {
  id: number;
  word: string;
  meaning: string;
  video_id: string;
  sentence_index: number;
  sentence_text: string;
  sentence_ko: string;
  created_at: string;
};

export type NewSavedWord = Omit<SavedWord, "id" | "created_at">;

/** The signed-in user's saved entry for this word in this sentence: its id, null if none, or "signed-out". */
export async function findSavedWord(videoId: string, index: number, word: string): Promise<number | null | "signed-out"> {
  const supabase = createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) return "signed-out";
  const { data, error } = await supabase
    .from("saved_words")
    .select("id")
    .match({ video_id: videoId, sentence_index: index, word })
    .maybeSingle();
  if (error) throw error;
  return data?.id ?? null;
}

/** Adds the word to the signed-in user's list and returns its id. */
export async function addSavedWord(entry: NewSavedWord): Promise<number> {
  const supabase = createClient();
  // user_id comes from the column default, auth.uid(); RLS checks it too.
  const { data, error } = await supabase.from("saved_words").insert(entry).select("id").single();
  if (error) throw error;
  return data.id;
}

export async function removeSavedWord(id: number) {
  const supabase = createClient();
  const { error } = await supabase.from("saved_words").delete().eq("id", id);
  if (error) throw error;
}
