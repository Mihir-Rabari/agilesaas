import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";

export type ContentKind = "blog" | "docs";

export interface ContentMeta {
  slug: string;
  title: string;
  description: string;
  /** ISO date string. */
  date: string;
  author: string;
  tags: string[];
  order: number;
}

export interface ContentItem extends ContentMeta {
  body: string;
}

const SLUG = /^[a-z0-9][a-z0-9-]*$/;

function dirFor(kind: ContentKind): string {
  return path.join(process.cwd(), "content", kind);
}

function parse(kind: ContentKind, slug: string, raw: string): ContentItem {
  const { data, content } = matter(raw);
  const date =
    data.date instanceof Date ? data.date.toISOString() : String(data.date ?? "1970-01-01");
  return {
    slug,
    title: String(data.title ?? slug),
    description: String(data.description ?? ""),
    date,
    author: String(data.author ?? "AgileSaaS Team"),
    tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
    order: typeof data.order === "number" ? data.order : 100,
    body: content,
  };
}

/** All items of a kind. Blog is newest first, docs follow the `order` front matter field. */
export function listContent(kind: ContentKind): ContentItem[] {
  const dir = dirFor(kind);
  if (!fs.existsSync(dir)) return [];
  const items = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".mdx"))
    .map((f) => f.replace(/\.mdx$/, ""))
    .filter((slug) => SLUG.test(slug))
    .map((slug) => parse(kind, slug, fs.readFileSync(path.join(dir, `${slug}.mdx`), "utf8")));
  return kind === "blog"
    ? items.sort((a, b) => b.date.localeCompare(a.date))
    : items.sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
}

/** Returns null for unknown or malformed slugs. The slug check blocks path traversal. */
export function getContent(kind: ContentKind, slug: string): ContentItem | null {
  if (!SLUG.test(slug)) return null;
  const file = path.join(dirFor(kind), `${slug}.mdx`);
  if (!fs.existsSync(file)) return null;
  return parse(kind, slug, fs.readFileSync(file, "utf8"));
}
