import { redirect } from "next/navigation";

import { ApiKeyForm } from "@/components/api-key-form";
import { ProfileForm } from "@/components/profile-form";
import { createClient } from "@/lib/supabase/server";

export default async function SettingsPage() {
  const supabase = await createClient();

  // Verified on the server. proxy.ts redirects too, but the page decides for itself.
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) {
    redirect("/auth/login?next=/settings");
  }

  // RLS limits this query to the signed-in user's own row.
  const { data: profile } = await supabase
    .from("profiles")
    .select("email, display_name")
    .eq("id", userId)
    .single();

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-6 py-24">
      <ProfileForm
        email={profile?.email ?? ""}
        displayName={profile?.display_name ?? ""}
      />
      <ApiKeyForm />
    </main>
  );
}
