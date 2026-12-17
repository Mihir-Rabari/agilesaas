import { escapeHtml } from "@agilesaas/security";
import { z } from "zod";

export const dynamic = "force-dynamic";

const body = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.string().email(),
  message: z.string().trim().min(1).max(5000),
});

/**
 * Validates the message. Delivery (email, CRM lead) is product-specific (SCAFFOLD):
 * hook a mailer or `@agilesaas/crm` in here.
 */
export async function POST(req: Request): Promise<Response> {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid body" }, { status: 400 });
  console.info("contact message received", { name: escapeHtml(parsed.data.name) });
  return Response.json({ ok: true }, { status: 202 });
}
