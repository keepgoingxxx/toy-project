import Link from "next/link";
import { notFound } from "next/navigation";
import { timingAdmin } from "@/lib/practice/timing-overrides";
import { users } from "./actions";
import { Accounts } from "./accounts";

export default async function UsersPage() {
  if (!(await timingAdmin(true))) notFound();
  return (
    <main className="mx-auto w-full max-w-3xl space-y-4 p-5">
      <Link href="/admin" className="text-sm text-muted-foreground">
        ← 관리자
      </Link>
      <h1 className="mt-4 text-2xl font-bold">사용자 관리</h1>
      <p className="text-sm text-muted-foreground">
        분석을 중지하면 새 영상 등록과 추가 자막 생성 요청이 제한돼요. 기존 영상과 학습 기록은 유지돼요. 시간은
        한국 기준이에요.
      </p>
      <Accounts initial={await users("", 0)} />
    </main>
  );
}
