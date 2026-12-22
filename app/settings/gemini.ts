"use server";

import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { keyCookie, loginTag, validKey } from "@/lib/transcription/personal-key";

const options = {
  httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/",
} as const;

export async function clearKey() {
  (await cookies()).set(keyCookie, "", { ...options, maxAge: 0 });
}

export async function saveKey(input: string) {
  const { data } = await (await createClient()).auth.getClaims();
  const login = data?.claims;
  if (!login?.sub || !login.session_id) return "다시 로그인해 주세요.";
  const key = typeof input === "string" ? input.trim() : "";
  if (!validKey(key)) return "API 키 형식을 확인해 주세요.";
  try {
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", {
      headers: { "x-goog-api-key": key },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if ([400, 401, 403].includes(res.status)) return "키 또는 Gemini API 접근 권한을 확인해 주세요.";
    if (!res.ok) return "키를 확인할 수 없어요. 잠시 후 다시 시도해 주세요.";
  } catch {
    return "Gemini에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.";
  }
  (await cookies()).set(keyCookie, loginTag(login) + key, options);
  return null;
}
