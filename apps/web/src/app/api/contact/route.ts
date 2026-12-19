import { getEnv } from "@agilesaas/config";
import { z } from "zod";
import { rateLimit } from "@/lib/server";
import { createMailProvider, deliverContact } from "@/lib/mail";

export const dynamic = "force-dynamic";

const body = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.string().email(),
  message: z.string().trim().min(1).max(5000),
});

/** Validates the message and delivers it through the configured mail provider. */
export async function POST(req: Request): Promise<Response> {
  const limited = await rateLimit(req, "contact", { limit: 5, windowMs: 60_000 });
  if (limited) return limited;
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid body" }, { status: 400 });
  const env = getEnv();
  try {
    await deliverContact(
      createMailProvider(env),
      {
        from: env.MAIL_FROM ?? "contact@localhost",
        to: env.CONTACT_TO_EMAIL ?? "contact@localhost",
      },
      parsed.data,
    );
  } catch (err) {
    console.error("contact delivery failed", err instanceof Error ? err.message : err);
    return Response.json({ error: "could not send message" }, { status: 502 });
  }
  return Response.json({ ok: true }, { status: 202 });
}
