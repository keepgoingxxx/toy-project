"use server";

import { revalidatePath } from "next/cache";

import { createClient } from "@/lib/supabase/server";

export type ProfileState = {
  status: "idle" | "success" | "error";
  message?: string;
};

const MAX_DISPLAY_NAME_LENGTH = 50;

export async function updateProfile(
  _prevState: ProfileState,
  formData: FormData
): Promise<ProfileState> {
  const supabase = await createClient();

  // Decide who the user is on the server, never from the form.
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) {
    return { status: "error", message: "Sign in again to save your changes." };
  }

  const displayName = String(formData.get("display_name") ?? "").trim();
  if (displayName.length > MAX_DISPLAY_NAME_LENGTH) {
    return {
      status: "error",
      message: `Display name must be ${MAX_DISPLAY_NAME_LENGTH} characters or fewer.`,
    };
  }

  // RLS limits this update to the signed-in user's own row.
  const { data: rows, error } = await supabase
    .from("profiles")
    .update({ display_name: displayName || null })
    .eq("id", userId)
    .select("id");

  if (error || !rows?.length) {
    return { status: "error", message: "Could not save your profile." };
  }

  revalidatePath("/settings");
  return { status: "success", message: "Saved." };
}
