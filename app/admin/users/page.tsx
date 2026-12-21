import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

async function adminClient() {
  const db = await createClient();
  const { data } = await db.rpc("membership_status");
  if (data !== "admin") notFound();
  return db;
}

async function approve(form: FormData) {
  "use server";
  const db = await adminClient();
  const { data, error } = await db.rpc("approve_member", {
    target: form.get("id"), expected_email: form.get("email"),
  });
  redirect(data === true && !error ? "/admin/users?result=ok" : "/admin/users?result=retry");
}

type Member = { user_id: string; email: string; requested_at: string };

export default async function Users({ searchParams }: {
  searchParams: Promise<{ result?: string }>;
}) {
  const db = await adminClient();
  const { data, error } = await db.rpc("pending_members");
  const members: Member[] = data ?? [];
  const { result } = await searchParams;
  return (
    <main className="mx-auto w-full max-w-2xl space-y-5 px-5 py-12">
      <h1 className="text-2xl font-semibold">회원가입 승인 관리</h1>
      {result && <p role="status">{result === "ok" ? "승인했습니다." : "승인하지 못했습니다. 신청 정보를 다시 확인해 주세요."}</p>}
      <p className="text-sm text-muted-foreground">이메일 소유 여부는 자동으로 확인되지 않습니다. 본인에게 가입 사실을 확인한 뒤 승인해 주세요.</p>
      {error ? <p role="alert">목록을 불러오지 못했습니다. 다시 시도해 주세요.</p> :
        !members.length ? <p>승인 대기 중인 회원이 없습니다.</p> :
        <ul className="divide-y rounded-xl border bg-card">
          {members.map(m => (
            <li key={m.user_id} className="flex items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <p className="break-all font-medium">{m.email}</p>
                <p className="text-sm text-muted-foreground">{new Date(m.requested_at).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}</p>
              </div>
              <form action={approve} className="shrink-0">
                <input type="hidden" name="id" value={m.user_id} />
                <input type="hidden" name="email" value={m.email} />
                <button className="rounded-lg bg-primary px-4 py-2 text-primary-foreground" aria-label={m.email + " 승인"}>승인</button>
              </form>
            </li>
          ))}
        </ul>}
    </main>
  );
}
