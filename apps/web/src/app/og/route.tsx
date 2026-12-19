import { ImageResponse } from "next/og";
import { site } from "@/lib/site";

export const runtime = "edge";

/** Generates a 1200x630 social card: /og?title=...&description=... */
export function GET(req: Request): Response {
  const { searchParams } = new URL(req.url);
  const title = (searchParams.get("title") ?? site.name).slice(0, 100);
  const description = (searchParams.get("description") ?? site.tagline).slice(0, 160);
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: 72,
        background: "#0f172a",
        color: "#f8fafc",
      }}
    >
      <div style={{ fontSize: 32, opacity: 0.8 }}>{site.name}</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
        <div style={{ fontSize: 72, fontWeight: 700, lineHeight: 1.1 }}>{title}</div>
        <div style={{ fontSize: 30, opacity: 0.75 }}>{description}</div>
      </div>
    </div>,
    { width: 1200, height: 630 },
  );
}
