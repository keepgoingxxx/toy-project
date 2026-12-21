import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PROTECTED_PATHS = ["/settings", "/admin", "/auth/pending"];

function isProtected(pathname: string) {
  return PROTECTED_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`)
  );
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  // Create a new client on every request. Never keep it in a global variable.
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // Do not run code between createServerClient and getClaims(). Removing
  // getClaims() can log users out at random, because it refreshes the session.
  const { data } = await supabase.auth.getClaims();

  const path = request.nextUrl.pathname;
  const login = !data?.claims && isProtected(path);
  let blocked = false;
  if (data?.claims && path !== "/auth/pending" && path !== "/auth/pending/") {
    const { data: status } = await supabase.rpc("membership_status");
    blocked = status !== "approved" && status !== "admin";
  }

  if (login || blocked) {
    const url = request.nextUrl.clone();
    url.pathname = login ? "/auth/login" : "/auth/pending";
    url.search = "";
    if (login) url.searchParams.set("next", path);
    const redirect = NextResponse.redirect(url, request.method === "POST" ? 303 : 307);
    // Keep any cookies the refresh just set (for example a cleared session).
    supabaseResponse.cookies
      .getAll()
      .forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  }

  // Return supabaseResponse as it is, or the browser and server cookies drift
  // apart and the session ends early.
  return supabaseResponse;
}
