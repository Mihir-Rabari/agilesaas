import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@agilesaas/ui/styles.css";
import { AnalyticsProvider } from "@/components/analytics-provider";
import { JsonLd } from "@/components/json-ld";
import { buildMetadata, organizationLd } from "@/lib/seo";
import { site } from "@/lib/site";

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  ...buildMetadata({ path: "/" }),
  title: { default: `${site.name}: ${site.tagline}`, template: `%s | ${site.name}` },
  alternates: {
    canonical: site.url,
    types: { "application/rss+xml": `${site.url}/feed.xml` },
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-background font-sans text-foreground antialiased">
        <JsonLd data={organizationLd()} />
        <AnalyticsProvider>{children}</AnalyticsProvider>
      </body>
    </html>
  );
}
