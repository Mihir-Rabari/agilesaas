import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@agilesaas/ui/styles.css";

export const metadata: Metadata = {
  title: { default: "AgileSaaS Admin", template: "%s | AgileSaaS Admin" },
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-background font-sans text-foreground antialiased">
        {children}
      </body>
    </html>
  );
}
