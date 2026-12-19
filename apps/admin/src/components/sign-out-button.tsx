"use client";

import { createAuthClient } from "better-auth/react";
import { useRouter } from "next/navigation";
import { Button } from "@agilesaas/ui";

const authClient = createAuthClient();

export function SignOutButton() {
  const router = useRouter();
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={async () => {
        await authClient.signOut();
        router.push("/sign-in");
        router.refresh();
      }}
    >
      Sign out
    </Button>
  );
}
