import { hmacHex } from "@agilesaas/security";

export function signRazorpayWebhookForTest(raw: string, secret: string): string {
  return hmacHex(raw, secret, "sha256");
}
