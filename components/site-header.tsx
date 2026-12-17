import Link from "next/link";

import { EarMascot } from "@/components/brand/ear-mascot";
import { LogoutButton } from "@/components/logout-button";
import { buttonVariants } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";

export async function SiteHeader() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const isSignedIn = Boolean(data?.claims);

  return (
    <header className="border-b">
      <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between px-6">
        <Link href="/" className="flex items-center gap-2 font-heading font-semibold tracking-tight">
          <EarMascot className="size-7" />
          아직은 내 귀로
        </Link>
        <nav className="flex items-center gap-2">
          <Link
            href="/missed"
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            틀린 문장
          </Link>
          <Link href="/words" className={buttonVariants({ variant: "ghost", size: "sm" })}>
            단어장
          </Link>
          {isSignedIn ? (
            <>
              <Link
                href="/settings"
                className={buttonVariants({ variant: "ghost", size: "sm" })}
              >
                Settings
              </Link>
              <LogoutButton />
            </>
          ) : (
            <Link
              href="/auth/login"
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Sign in
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
