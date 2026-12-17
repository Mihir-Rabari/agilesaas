import { createHmac, timingSafeEqual } from "node:crypto";

export type HmacAlgorithm = "sha256" | "sha1" | "sha512";

/** Constant-time string comparison. Returns false on length mismatch. */
export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export function hmacHex(payload: string | Buffer, secret: string, alg: HmacAlgorithm = "sha256") {
  return createHmac(alg, secret).update(payload).digest("hex");
}

/**
 * Verify a hex HMAC signature over the raw request body.
 * Always pass the raw body, not re-serialized JSON.
 */
export function verifyHmacSignature(
  payload: string | Buffer,
  signature: string | null | undefined,
  secret: string,
  alg: HmacAlgorithm = "sha256",
): boolean {
  if (!signature || !secret) return false;
  return safeEqual(hmacHex(payload, secret, alg), signature.trim());
}
