/** Single source of truth for site identity. Override per product via env. */
export const site = {
  name: "AgileSaaS",
  tagline: "Ship your SaaS in days, not quarters",
  description:
    "AgileSaaS is an open framework for building SaaS products with authentication, billing, AI agents, CRM and an admin console already wired together.",
  url: (process.env.NEXT_PUBLIC_SITE_URL ?? process.env.APP_URL ?? "http://localhost:3000").replace(
    /\/$/,
    "",
  ),
  twitter: "@agilesaas",
  email: "hello@agilesaas.example",
  locale: "en_US",
} as const;

export function absoluteUrl(path = "/"): string {
  return `${site.url}${path.startsWith("/") ? path : `/${path}`}`;
}
