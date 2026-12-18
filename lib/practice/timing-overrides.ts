import { createHash } from "node:crypto";
import type { PracticeSentence } from "./material";
import { createClient } from "@/lib/supabase/server";

export type Point = { start: number; end: number };
export type Patch = Point & { index: number; source: string };

export function fingerprint(row: PracticeSentence) {
  return createHash("sha256")
    .update(JSON.stringify([row.text, row.start, row.end]))
    .digest("hex");
}

export async function timingAdmin(manageUsers = false) {
  const client = await createClient();
  const { data } = await client.auth.getClaims();
  if (!data?.claims?.sub) return false;
  const result = await client
    .from("timing_admins")
    .select("user_id,manage_users")
    .eq("user_id", data.claims.sub)
    .maybeSingle();
  return (
    !result.error &&
    result.data?.user_id === data.claims.sub &&
    (!manageUsers || result.data.manage_users === true)
  );
}

export function validPoint(point: Point, duration: number) {
  return (
    Number.isFinite(point?.start) &&
    Number.isFinite(point?.end) &&
    point.start >= 0 &&
    point.end <= duration &&
    point.end - point.start >= 0.1
  );
}

export function mergeTiming(rows: PracticeSentence[], patches: Patch[], duration: number) {
  const result = rows.slice();
  const seen = new Set<number>();
  for (const patch of patches) {
    const i = patch?.index;
    if (
      !Number.isInteger(i) ||
      !rows[i] ||
      seen.has(i) ||
      !validPoint(patch, duration) ||
      patch.source !== fingerprint(rows[i])
    )
      throw new Error("invalid timing");
    seen.add(i);
    result[i] = { ...rows[i], start: patch.start, end: patch.end };
  }
  for (let i = 1; i < rows.length; i++) {
    if ((seen.has(i) || seen.has(i - 1)) && result[i - 1].end > result[i].start) throw new Error("overlap");
  }
  return result;
}

export async function readTiming(id: string, rows: PracticeSentence[], duration: number) {
  const client = await createClient();
  const { data, error } = await client
    .from("timing_overrides")
    .select("revision,patches")
    .eq("video_id", id)
    .maybeSingle();
  if (error) throw new Error("timing storage unavailable");
  const patches: Patch[] = data?.patches ?? [];
  const revision: string | null = data?.revision ?? null;
  const active = patches.filter((p) => rows[p?.index] && p.source === fingerprint(rows[p.index]));
  return { revision, patches: active, sentences: mergeTiming(rows, active, duration) };
}
