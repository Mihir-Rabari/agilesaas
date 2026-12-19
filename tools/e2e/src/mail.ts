import { MAIL_URL } from "./env.ts";

interface Message {
  to: string[];
  subject: string;
  text: string;
}

/** Waits for a message to the address and returns the first link in its text. */
export async function waitForLink(to: string, timeoutMs = 20_000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await fetch(`${MAIL_URL}/messages?to=${encodeURIComponent(to)}`);
    const messages = (await res.json()) as Message[];
    const link = messages.at(-1)?.text.match(/https?:\/\/\S+/)?.[0];
    if (link) return link;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No mail for ${to} within ${timeoutMs} ms`);
}
