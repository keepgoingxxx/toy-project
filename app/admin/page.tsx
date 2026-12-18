import Link from "next/link";
import { notFound } from "next/navigation";
import { timingAdmin } from "@/lib/practice/timing-overrides";

export default async function AdminPage() {
  if (!(await timingAdmin())) notFound();
  return (
    <main className="mx-auto w-full max-w-xl space-y-4 px-4 py-8">
      <h1 className="text-2xl font-bold">관리자</h1>
      <Link href="/admin/timing" className="block rounded-xl border bg-card p-5">
        싱크 검증 →<p className="mt-2 text-sm text-muted-foreground">기존 영상 재분석 · 구간 비교 · 선택 적용</p>
      </Link>
      {(await timingAdmin(true)) && (
        <Link href="/admin/users" className="block rounded-xl border bg-card p-5">
          사용자 관리 →<p className="mt-2 text-sm text-muted-foreground">계정 검색 · 영상 분석 권한 관리</p>
        </Link>
      )}
    </main>
  );
}
