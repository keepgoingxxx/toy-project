"use client";

import { LogOutIcon } from "lucide-react";
import { useRouter } from "next/navigation";

import { clearKey } from "@/app/settings/gemini";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";

export function LogoutButton() {
  const router = useRouter();

  const logout = async () => {
    const supabase = createClient();
    await clearKey().catch(() => undefined);
    await supabase.auth.signOut();
    router.push("/");
    // The shared header is rendered on the server, so refresh it.
    router.refresh();
  };

  return (
    <Button variant="outline" size="sm" onClick={logout}>
      <LogOutIcon aria-hidden className="size-4 sm:hidden" />
      <span className="max-sm:sr-only">Sign out</span>
    </Button>
  );
}
