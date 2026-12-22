import { personalKey } from "@/lib/transcription/personal-key";
import { listVideos } from "@/lib/practice/catalog";
import { SyncManager } from "./sync-manager";
import Link from "next/link";
import { redirect } from "next/navigation";

import { ApiKeyForm } from "@/components/api-key-form";
import { ProfileForm } from "@/components/profile-form";
import { createClient } from "@/lib/supabase/server";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ sync?: string }> }) {
  const supabase = await createClient();

  // Verified on the server. proxy.ts redirects too, but the page decides for itself.
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) {
    redirect("/auth/login?next=/settings");
  }

  const { data: status } = await supabase.rpc("membership_status");
  if (status === "admin" && (await searchParams).sync === "1") {
    const videos = (await listVideos())
      .filter((v) => v.complete && v.sentenceCount > 0)
      .map(({ id, title, durationSec, sentenceCount }) => ({ id, title, durationSec, sentenceCount }));
    return <SyncManager videos={videos} configured={Boolean(await personalKey(data.claims))} />;
  }
  // RLS limits this query to the signed-in user's own row.
  const { data: profile } = await supabase
    .from("profiles")
    .select("email, display_name")
    .eq("id", userId)
    .single();

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-6 py-24">
      {status === "admin" && (
        <div className="flex flex-wrap justify-center gap-3">
          <Link className="rounded-lg border px-5 py-3" href="/settings?sync=1">
            영상 싱크 관리
          </Link>
          <Link className="rounded-lg bg-primary px-5 py-3 text-primary-foreground" href="/admin/users">
            회원가입 승인 관리
          </Link>
        </div>
      )}
      <ProfileForm email={profile?.email ?? ""} displayName={profile?.display_name ?? ""} />
      <ApiKeyForm configured={Boolean(await personalKey(data.claims))} />
    </main>
  );
}
