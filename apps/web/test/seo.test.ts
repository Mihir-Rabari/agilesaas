import { describe, expect, it } from "vitest";
import { GET as llmsFull } from "@/app/llms-full.txt/route";
import { GET as llms } from "@/app/llms.txt/route";
import { GET as feed } from "@/app/feed.xml/route";
import robots, { AI_CRAWLERS } from "@/app/robots";
import sitemap from "@/app/sitemap";
import { getContent, listContent } from "@/lib/content";
import {
  articleLd,
  buildMetadata,
  faqLd,
  organizationLd,
  productLd,
  serializeJsonLd,
} from "@/lib/seo";
import { faqs, plans } from "@/lib/marketing";

describe("sitemap.xml", () => {
  const entries = sitemap();
  const urls = entries.map((e) => e.url);

  it("lists static pages, blog posts and docs with absolute URLs", () => {
    expect(urls).toContain("http://localhost:3000/");
    expect(urls).toContain("http://localhost:3000/pricing");
    expect(urls).toContain("http://localhost:3000/blog/launching-agilesaas");
    expect(urls).toContain("http://localhost:3000/docs/getting-started");
    expect(urls.every((u) => u.startsWith("http"))).toBe(true);
  });

  it("does not expose private routes", () => {
    expect(urls.some((u) => u.includes("/dashboard") || u.includes("/api/"))).toBe(false);
  });
});

describe("robots.txt", () => {
  const r = robots();
  const rules = Array.isArray(r.rules) ? r.rules : [r.rules];

  it("points to the sitemap", () => {
    expect(r.sitemap).toBe("http://localhost:3000/sitemap.xml");
  });

  it("allows AI crawlers explicitly and blocks private paths", () => {
    for (const bot of AI_CRAWLERS) {
      const rule = rules.find((x) => x.userAgent === bot);
      expect(rule?.allow).toBe("/");
    }
    const all = rules.find((x) => x.userAgent === "*");
    expect(all?.disallow).toContain("/dashboard");
  });
});

describe("llms.txt", () => {
  it("serves an index as plain text", async () => {
    const res = llms();
    expect(res.headers.get("content-type")).toContain("text/plain");
    const text = await res.text();
    expect(text.startsWith("# AgileSaaS")).toBe(true);
    expect(text).toContain("/blog/launching-agilesaas");
    expect(text).toContain("/llms-full.txt");
  });

  it("serves full text including FAQ and blog bodies", async () => {
    const text = await llmsFull().text();
    expect(text).toContain("What is AgileSaaS?");
    expect(text).toContain("Starter");
    expect(text).toContain("What is included");
  });
});

describe("rss feed", () => {
  it("is valid-looking RSS with escaped content", async () => {
    const res = feed();
    expect(res.headers.get("content-type")).toContain("application/rss+xml");
    const xml = await res.text();
    expect(xml).toContain('<rss version="2.0"');
    expect(xml).toContain("<link>http://localhost:3000/blog/launching-agilesaas</link>");
  });
});

describe("structured data and metadata", () => {
  it("builds canonical and OG metadata", () => {
    const m = buildMetadata({ title: "Pricing", path: "/pricing" });
    expect(m.alternates?.canonical).toBe("http://localhost:3000/pricing");
    expect(m.openGraph?.url).toBe("http://localhost:3000/pricing");
    expect(JSON.stringify(m.openGraph?.images)).toContain("/og?title=Pricing");
  });

  it("builds Organization, Article, FAQ and Product JSON-LD", () => {
    expect(organizationLd()["@type"]).toBe("Organization");
    const post = getContent("blog", "launching-agilesaas")!;
    expect(articleLd(post, "/blog/launching-agilesaas")["@type"]).toBe("Article");
    const faq = faqLd(faqs) as { mainEntity: unknown[] };
    expect(faq.mainEntity).toHaveLength(faqs.length);
    const product = productLd(plans) as { offers: { priceCurrency: string }[] };
    expect(product.offers[0]?.priceCurrency).toBe("INR");
  });

  it("escapes < in serialized JSON-LD to prevent script breakout", () => {
    expect(serializeJsonLd({ name: "</script><b>" })).not.toContain("<");
  });
});

describe("content loader", () => {
  it("sorts blog posts newest first", () => {
    const dates = listContent("blog").map((p) => p.date);
    expect([...dates].sort().reverse()).toEqual(dates);
  });

  it("rejects path traversal slugs", () => {
    expect(getContent("blog", "../../package")).toBeNull();
    expect(getContent("docs", "..%2f..%2fetc")).toBeNull();
    expect(getContent("blog", "nope")).toBeNull();
  });
});
