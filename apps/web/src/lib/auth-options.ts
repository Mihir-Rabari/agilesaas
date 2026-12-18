import type { Env } from "@agilesaas/config";
import { createMailProvider, verificationSender, type MailProvider } from "./mail";

/**
 * Throws when production would run with the console mail provider, which cannot deliver
 * verification links. Called at server start from instrumentation and again when auth is built.
 */
export function assertProductionMail(env: Pick<Env, "MAIL_PROVIDER" | "NODE_ENV">): void {
  if (env.MAIL_PROVIDER === "console" && env.NODE_ENV === "production") {
    throw new Error("MAIL_PROVIDER must be smtp or ses in production so email verification works");
  }
}

/**
 * Email and password settings for the web app. With a real mail provider, password sign-in
 * waits for the verification link. The console provider cannot deliver the link, so it only
 * works outside production, where verification stays optional. In production it is refused
 * at server start (see instrumentation.ts) rather than silently accepting unverified accounts.
 */
export function emailAuthOptions(env: Env, provider: MailProvider = createMailProvider(env)) {
  assertProductionMail(env);
  const mailConfigured = env.MAIL_PROVIDER !== "console";
  return {
    emailPassword: { enabled: true, requireEmailVerification: mailConfigured },
    sendVerificationEmail: verificationSender(provider, env.MAIL_FROM ?? "noreply@localhost"),
  };
}
