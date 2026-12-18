import { TOTP, URI } from "otpauth";

const PERIOD_MS = 30_000;
let lastCounter = -1;

/** Reads the shared secret from the otpauth URI the app returns during enrollment. */
export function secretFromUri(uri: string): string {
  const parsed = URI.parse(uri);
  if (!(parsed instanceof TOTP)) throw new Error("Not a TOTP URI");
  return parsed.secret.base32;
}

/**
 * Returns the current code. Waits for the next period when this process already used the
 * current one, so one code is never submitted twice.
 */
export async function nextCode(secret: string): Promise<string> {
  const totp = new TOTP({ secret, digits: 6, period: 30, algorithm: "SHA1" });
  for (;;) {
    const counter = Math.floor(Date.now() / PERIOD_MS);
    if (counter !== lastCounter) {
      lastCounter = counter;
      return totp.generate();
    }
    await new Promise((r) => setTimeout(r, 500));
  }
}
