"use client";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";

export function LogoutButton() {
  const router = useRouter();

  const logout = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/");
    // The shared header is rendered on the server, so refresh it.
    router.refresh();
  };

  return (
    <Button variant="outline" size="sm" onClick={logout}>
      Sign out
    </Button>
  );
}
