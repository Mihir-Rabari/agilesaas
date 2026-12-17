import type { ReactNode } from "react";
import { SignOutButton } from "./sign-out-button";

export function MessagePage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-bold">{title}</h1>
      <p className="text-muted-foreground">{children}</p>
      <div>
        <SignOutButton />
      </div>
    </main>
  );
}
