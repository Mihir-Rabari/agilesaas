import type { Env } from "@agilesaas/config";

export interface MailMessage {
  to: string;
  from: string;
  replyTo?: string;
  subject: string;
  text: string;
}

/** Implement this to add another mail transport. */
export interface MailProvider {
  send(message: MailMessage): Promise<void>;
}

/** Logs the message instead of sending it. Default for local development. */
export class ConsoleMailProvider implements MailProvider {
  async send(message: MailMessage): Promise<void> {
    console.info("mail (console provider)", {
      to: message.to,
      subject: message.subject,
      // Local development only: lets you copy a verification link without a mail server. The
      // text holds a live token, so staging and preview (any other NODE_ENV) never log it.
      ...(process.env.NODE_ENV === "development" ? { text: message.text } : {}),
    });
  }
}

export class SmtpMailProvider implements MailProvider {
  constructor(private readonly url: string) {}
  async send(message: MailMessage): Promise<void> {
    const { createTransport } = await import("nodemailer");
    await createTransport(this.url).sendMail(message);
  }
}

export class SesMailProvider implements MailProvider {
  constructor(private readonly region: string) {}
  async send(message: MailMessage): Promise<void> {
    const { SESv2Client, SendEmailCommand } = await import("@aws-sdk/client-sesv2");
    await new SESv2Client({ region: this.region }).send(
      new SendEmailCommand({
        FromEmailAddress: message.from,
        Destination: { ToAddresses: [message.to] },
        ReplyToAddresses: message.replyTo ? [message.replyTo] : undefined,
        Content: {
          Simple: {
            Subject: { Data: message.subject },
            Body: { Text: { Data: message.text } },
          },
        },
      }),
    );
  }
}

export function createMailProvider(env: Env): MailProvider {
  switch (env.MAIL_PROVIDER) {
    case "smtp":
      return new SmtpMailProvider(env.SMTP_URL ?? "");
    case "ses":
      return new SesMailProvider(env.AWS_REGION);
    default:
      return new ConsoleMailProvider();
  }
}

export interface ContactSubmission {
  name: string;
  email: string;
  message: string;
}

/** Strip CR and LF so user input cannot inject headers or split a subject line. */
function oneLine(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

/** Send a contact submission to the configured inbox. */
export async function deliverContact(
  provider: MailProvider,
  opts: { from: string; to: string },
  submission: ContactSubmission,
): Promise<void> {
  await provider.send({
    from: opts.from,
    to: opts.to,
    replyTo: oneLine(submission.email),
    subject: `Contact form: ${oneLine(submission.name)}`.slice(0, 200),
    text: `From: ${oneLine(submission.name)} <${oneLine(submission.email)}>\n\n${submission.message}`,
  });
}

/** Build the verification callback for `AuthConfig.sendVerificationEmail`. */
export function verificationSender(provider: MailProvider, from: string) {
  return async ({ user, url }: { user: { email: string; name: string }; url: string }) => {
    await provider.send({
      from,
      to: user.email,
      subject: "Verify your email",
      text: `Hi ${oneLine(user.name)},\n\nConfirm your email address by opening this link:\n\n${url}\n\nIf you did not create an account, ignore this message.`,
    });
  };
}
