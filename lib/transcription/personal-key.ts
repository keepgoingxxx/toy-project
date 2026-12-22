import { cookies } from "next/headers";

export const keyCookie = process.env.NODE_ENV === "production" ? "__Host-gemini" : "gemini";
export const validKey = (key: string) => /^[A-Za-z0-9_-]{20,256}$/.test(key);

// Bind the session cookie to the verified Supabase login, including across account switches.
type Login = { sub: string; session_id?: unknown };
export function loginTag(login: Login) {
  return login.sub + "." + login.session_id + ".";
}

export async function personalKey(login: Login) {
  if (!login.session_id) return;
  const value = (await cookies()).get(keyCookie)?.value;
  const tag = loginTag(login);
  if (!value?.startsWith(tag)) return;
  const key = value.slice(tag.length);
  return validKey(key) ? key : undefined;
}
