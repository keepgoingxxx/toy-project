"use server";

import { createClient } from "@/lib/supabase/server";
import { personalKey } from "@/lib/transcription/personal-key";
import { syncSource } from "@/lib/practice/catalog";
import { overlay, windows, type Change, type Engine, type Snapshot } from "@/lib/practice/sync-plan";
import { analyze, SyncError } from "./sync-api";

async function admin(id: string) {
  const db = await createClient();
  const { data } = await db.auth.getClaims();
  if (
    typeof id !== "string" ||
    !/^[-\w]{11}$/.test(id) ||
    !data?.claims?.sub ||
    (await db.rpc("membership_status")).data !== "admin"
  )
    throw new Error("관리자만 사용할 수 있습니다.");
  const source = await syncSource(id);
  if (!source?.video.complete || !source.sentences.length) throw new Error("완성된 자막이 없습니다.");
  return { db, source, login: data.claims };
}

export async function loadSync(id: string): Promise<Snapshot> {
  const { source: s } = await admin(id);
  return {
    revision: s.revision,
    available: s.available,
    undo: s.undo,
    lines: s.sentences.map(({ text, start, end, wordEdges }) => ({ text, start, end, wordEdges })),
  };
}

export async function runWindow(
  id: string,
  revision: number,
  model: Engine,
  index: number,
  form: FormData,
): Promise<{ changes: Change[] } | { error: string }> {
  const { source: s, login } = await admin(id);
  const key = await personalKey(login);
  if (!key) return { error: "설정에 개인 키를 다시 등록하세요." };
  if (
    !["gemini-transcribe-1", "gemini-3.8-flash", "gemini-3.5-flash-lite"].includes(model) ||
    !Number.isSafeInteger(index) ||
    revision !== s.revision
  )
    return { error: "영상 정보가 변경됐습니다. 다시 불러오세요." };
  const win = windows(s.sentences, s.video.durationSec, model === "gemini-transcribe-1")[index];
  if (!win) return { error: "분석할 구간이 없습니다." };
  try {
    const file = form.get("audio");
    return {
      changes: await analyze(
        key,
        model,
        id,
        s.sentences,
        s.video.durationSec,
        win,
        file && typeof file !== "string" ? file : undefined,
      ),
    };
  } catch (e) {
    return { error: e instanceof SyncError ? e.message : "분석이 중단됐습니다. 응답이나 연결을 확인하세요." };
  }
}

export async function publish(id: string, revision: number, changes: Change[] | null) {
  const { db, source: s } = await admin(id);
  if (!s.available || revision !== s.revision) return false;
  if (changes === null && !s.undo) return false;
  if (
    changes !== null &&
    (!Array.isArray(changes) || !changes.length || !overlay(s.sentences, changes, s.video.durationSec))
  )
    return false;
  const merged = new Map<number, Change>(s.active.map((c) => [c.index, c]));
  for (const { index, text, edges } of changes ?? []) merged.set(index, { index, text, edges });
  const rows = [...merged.values()];
  if (changes !== null && !overlay(s.original, rows, s.video.durationSec)) return false;
  const { data, error } = await db.rpc("publish_video_sync", {
    p_id: id,
    p_revision: revision,
    p_changes: changes === null ? [] : rows,
    p_restore: changes === null,
  });
  return !error && data === true;
}
