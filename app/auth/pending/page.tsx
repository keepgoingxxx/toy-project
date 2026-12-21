import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { LogoutButton } from "@/components/logout-button";

export default async function PendingPage() {
  const db = await createClient();
  const { data } = await db.auth.getClaims();
  if (!data?.claims) redirect("/auth/login");
  const { data: status, error } = await db.rpc("membership_status");
  if (status === "admin" || status === "approved") redirect("/");
  return (
    <main className="mx-auto my-auto w-full max-w-md p-6">
      <section className="space-y-5 rounded-2xl border bg-card p-7 shadow-sm">
        <h1 className="text-xl font-semibold">{error ? "승인 상태 확인 실패" : "관리자 승인 대기 중"}</h1>
        <p className="break-all font-medium">{data.claims.email}</p>
        <p className="text-sm leading-6 text-muted-foreground">
          {error ? "잠시 후 다시 시도해 주세요." : "가입 신청을 받았습니다. 관리자가 승인하면 이 계정으로 학습할 수 있어요."}
        </p>
        <div className="flex items-center justify-between">
          <form action="/auth/pending" method="get">
            <button className="rounded-lg bg-primary px-4 py-2 text-primary-foreground">승인 상태 확인</button>
          </form>
          <LogoutButton />
        </div>
      </section>
    </main>
  );
}
