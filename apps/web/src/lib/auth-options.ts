import type { Env } from "@agilesaas/config";
import { createMailProvider, verificationSender, type MailProvider } from "./mail";

/**
 * Email and password settings for the web app. With a real mail provider, password sign-in
 * waits for the verification link. The console provider cannot deliver the link, so it only
 * works outside production, where verification stays optional. In production it is refused
 * rather than silently accepting unverified accounts.
 */
export function emailAuthOptions(env: Env, provider: MailProvider = createMailProvider(env)) {
  const mailConfigured = env.MAIL_PROVIDER !== "console";
  if (!mailConfigured && env.NODE_ENV === "production") {
    throw new Error("MAIL_PROVIDER must be smtp or ses in production so email verification works");
  }
  return {
    emailPassword: { enabled: true, requireEmailVerification: mailConfigured },
    sendVerificationEmail: verificationSender(provider, env.MAIL_FROM ?? "noreply@localhost"),
  };
}
