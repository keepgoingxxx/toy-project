import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";

export const PAGE_SIZE = 50;

export function reviewPage(value: string | string[] | undefined) {
  const n = typeof value === "string" && /^[1-9]\d*$/.test(value) ? Number(value) : 1;
  const page = Number.isSafeInteger(n * PAGE_SIZE) ? n : 1;
  return { page, from: (page - 1) * PAGE_SIZE, to: page * PAGE_SIZE - 1 };
}

export function ReviewPages({ page, total, path }: { page: number; total: number; path: "/words" | "/missed" }) {
  const last = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (last === 1) return null;
  const style = buttonVariants({ variant: "outline", size: "sm" });
  return (
    <nav aria-label="목록 페이지" className="flex items-center justify-center gap-4 pb-6">
      {page > 1 && <Link prefetch={false} className={style} href={`${path}?page=${page - 1}`}>이전</Link>}
      <span className="text-sm">{page} / {last}</span>
      {page < last && <Link prefetch={false} className={style} href={`${path}?page=${page + 1}`}>다음</Link>}
    </nav>
  );
}
