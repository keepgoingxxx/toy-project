"use client";
import { useState, useTransition } from "react";
import { users, setBlocked, type Account } from "./actions";

const button = "rounded-lg border px-3 py-2 text-sm disabled:opacity-40";
const date = (value: string | null) =>
  value
    ? new Date(value).toLocaleString("ko-KR", {
        timeZone: "Asia/Seoul",
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "기록 없음";

export function Accounts({ initial }: { initial: Awaited<ReturnType<typeof users>> }) {
  const [rows, setRows] = useState(initial);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [message, say] = useState("");
  const [busy, run] = useTransition();
  function load(text: string, index: number, account?: Account) {
    if (
      account &&
      !window.confirm(
        `${account.email ?? account.id} 계정의 영상 분석을 ${account.blocked ? "허용" : "중지"}할까요?`,
      )
    )
      return;
    run(async () => {
      try {
        if (account && !(await setBlocked(account.id, !account.blocked))) return say("권한을 변경하지 못했어요.");
        setRows(await users(text, index));
        setPage(index);
        setQuery(text);
        say(account ? "분석 권한을 변경했어요." : "");
      } catch {
        say("목록을 새로 불러오지 못했어요. 권한을 확인한 뒤 새로고침하세요.");
      }
    });
  }
  return (
    <>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          load(String(new FormData(e.currentTarget).get("q") ?? ""), 0);
        }}
      >
        <input
          type="search"
          name="q"
          aria-label="이메일 또는 사용자 UUID"
          placeholder="이메일 또는 사용자 UUID"
          maxLength={128}
          className="min-w-0 flex-1 rounded-lg border px-3"
          disabled={busy}
        />
        <button className={button} disabled={busy}>
          검색
        </button>
      </form>
      <p role="status">{busy ? "처리 중…" : message}</p>
      {!rows.list.length && <p>일치하는 계정이 없어요.</p>}
      {rows.list.map((user) => (
        <article
          key={user.id}
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4"
        >
          <div className="min-w-0 space-y-1">
            <h2 className="break-all font-semibold">{user.email ?? user.id}</h2>
            <p className="text-xs text-muted-foreground">
              가입 {date(user.joined)} · 최근 로그인 {date(user.last_login)}
            </p>
            <p className="text-sm">{user.admin ? "관리자" : user.blocked ? "분석 중지됨" : "분석 허용됨"}</p>
          </div>
          {!user.admin && (
            <button className={button} disabled={busy} onClick={() => load(query, page, user)}>
              {user.blocked ? "분석 허용" : "분석 중지"}
            </button>
          )}
        </article>
      ))}
      <div className="flex items-center justify-center gap-4">
        <button className={button} disabled={busy || !page} onClick={() => load(query, page - 1)}>
          이전
        </button>
        {page + 1} 페이지
        <button className={button} disabled={busy || !rows.more} onClick={() => load(query, page + 1)}>
          다음
        </button>
      </div>
    </>
  );
}
