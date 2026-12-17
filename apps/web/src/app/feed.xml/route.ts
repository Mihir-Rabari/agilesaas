import { buildRss } from "@/lib/rss";

export const dynamic = "force-static";

export function GET(): Response {
  return new Response(buildRss(), {
    headers: {
      "content-type": "application/rss+xml; charset=utf-8",
      "cache-control": "public, max-age=3600",
    },
  });
}
