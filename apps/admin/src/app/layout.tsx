import type { Metadata } from "next";
import type { ReactNode } from "react";
import { connection } from "next/server";
import "@agilesaas/ui/styles.css";

export const metadata: Metadata = {
  title: { default: "AgileSaaS Admin", template: "%s | AgileSaaS Admin" },
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Render every admin page per request so Next.js can stamp the middleware nonce on its scripts.
  await connection();
  return (
    <html lang="en">
      <body className="min-h-screen bg-background font-sans text-foreground antialiased">
        {children}
      </body>
    </html>
  );
}
