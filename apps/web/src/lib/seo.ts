import type { Metadata } from "next";
import { absoluteUrl, site } from "./site";
import type { ContentItem } from "./content";
import type { Faq, Plan } from "./marketing";

export interface PageMetaInput {
  title?: string;
  description?: string;
  /** Path starting with "/". Used for the canonical URL. */
  path: string;
  type?: "website" | "article";
  publishedTime?: string;
  noindex?: boolean;
}

export function ogImageUrl(title: string, description?: string): string {
  const q = new URLSearchParams({ title });
  if (description) q.set("description", description);
  return absoluteUrl(`/og?${q.toString()}`);
}

/** Builds canonical, Open Graph and Twitter metadata for a page. */
export function buildMetadata(input: PageMetaInput): Metadata {
  const title = input.title ?? `${site.name}: ${site.tagline}`;
  const description = input.description ?? site.description;
  const url = absoluteUrl(input.path);
  const image = ogImageUrl(input.title ?? site.name, description);
  return {
    title,
    description,
    alternates: { canonical: url },
    robots: input.noindex ? { index: false, follow: false } : undefined,
    openGraph: {
      title,
      description,
      url,
      siteName: site.name,
      locale: site.locale,
      type: input.type ?? "website",
      publishedTime: input.publishedTime,
      images: [{ url: image, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image],
      site: site.twitter,
    },
  };
}

type JsonLd = Record<string, unknown>;

export function organizationLd(): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: site.name,
    url: site.url,
    description: site.description,
    email: site.email,
  };
}

export function articleLd(item: ContentItem, path: string): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: item.title,
    description: item.description,
    datePublished: item.date,
    author: { "@type": "Person", name: item.author },
    publisher: { "@type": "Organization", name: site.name, url: site.url },
    mainEntityOfPage: absoluteUrl(path),
    image: ogImageUrl(item.title, item.description),
  };
}

export function faqLd(faqs: Faq[]): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.question,
      acceptedAnswer: { "@type": "Answer", text: f.answer },
    })),
  };
}

export function productLd(plans: Plan[]): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: site.name,
    description: site.description,
    brand: { "@type": "Brand", name: site.name },
    offers: plans.map((p) => ({
      "@type": "Offer",
      name: p.name,
      description: p.description,
      price: (p.amountMinor / 100).toFixed(2),
      priceCurrency: p.currency,
      url: absoluteUrl("/pricing"),
      availability: "https://schema.org/InStock",
    })),
  };
}

/** Serialises JSON-LD safely for inline script tags (escapes "<"). */
export function serializeJsonLd(data: JsonLd | JsonLd[]): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
