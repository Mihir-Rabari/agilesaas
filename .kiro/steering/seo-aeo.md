---
inclusion: auto
name: seo-aeo
description: Use when adding or changing public pages in apps/web. Covers metadata, canonical URLs, sitemap, robots, llms.txt, JSON-LD structured data, OG images and RSS so pages rank in search and get cited by AI answer engines.
---

# SEO and AEO

Public marketing pages live in `apps/web/src/app/(marketing)`. Shared helpers are in `apps/web/src/lib`.

## Checklist for a new page

1. Export metadata through the helper in `src/lib/seo.ts`. Each page needs a unique title (under 60 characters), a description (under 160), and a canonical URL built with `absoluteUrl()` from `src/lib/site.ts`.
2. One `<h1>` per page, then ordered `<h2>` and `<h3>`. Use semantic elements (`main`, `article`, `nav`, `section`).
3. Add JSON-LD for the page type: Organization (site-wide), Article (blog), FAQPage (FAQ blocks), Product (pricing). Helpers live in `src/lib/seo.ts`. Output must match the visible content.
4. Add the path to `STATIC_PATHS` in `src/app/sitemap.ts`. Blog and docs content is picked up automatically.
5. Add a concise summary to `llms.txt` and the full text to `llms-full.txt` sources (`src/lib/llms.ts`) so AI engines can quote it.
6. Give the page an OG image (`src/app/og`) with the page title.
7. Keep `robots.ts` allowing search and AI crawlers (GPTBot, ClaudeBot, PerplexityBot, Google-Extended). Block only private paths such as `/dashboard` and `/api`.

## AEO writing

- Answer the question in the first paragraph, in one or two plain sentences.
- Use question-style headings for FAQ content and mirror them in FAQPage JSON-LD.
- State facts with numbers, dates and names. Avoid claims you cannot support.
- Apply `unslop-writing`.

## Verify

`pnpm --filter @agilesaas/web test` covers sitemap, robots and llms routes. After a build, fetch `/sitemap.xml`, `/robots.txt`, `/llms.txt` and `/feed.xml` from a running server.
