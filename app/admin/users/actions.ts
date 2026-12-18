"use server";
import { createClient } from "@/lib/supabase/server";
import { timingAdmin } from "@/lib/practice/timing-overrides";

export type Account = {
  id: string;
  email: string | null;
  joined: string;
  last_login: string | null;
  admin: boolean;
  blocked: boolean;
};

export async function users(query: string, page: number) {
  if (
    typeof query !== "string" ||
    query.length > 128 ||
    !Number.isInteger(page) ||
    page < 0 ||
    page > 100000 ||
    !(await timingAdmin(true))
  )
    throw new Error("forbidden");
  const client = await createClient();
  const { data, error } = await client.rpc("admin_users", { search_text: query.trim(), page_index: page });
  if (error) throw new Error("lookup failed");
  return { list: data.slice(0, 25) as Account[], more: data.length > 25 };
}

export async function setBlocked(target: string, blocked: boolean) {
  if (
    typeof target !== "string" ||
    !/^[a-f0-9-]{36}$/i.test(target) ||
    typeof blocked !== "boolean" ||
    !(await timingAdmin(true))
  )
    return false;
  const client = await createClient();
  const { error } = await client.rpc("admin_set_analysis_block", { target, blocked });
  return !error;
}
