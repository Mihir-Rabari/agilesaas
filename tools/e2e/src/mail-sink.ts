// Minimal SMTP sink for browser tests. Accepts any message on SMTP_PORT and serves what it
// received over HTTP on HTTP_PORT, so tests can read the verification link. Test use only.
import { createServer as createHttp } from "node:http";
import { createServer as createSmtp } from "node:net";

const SMTP_PORT = Number(process.env.E2E_SMTP_PORT ?? 2525);
const HTTP_PORT = Number(process.env.E2E_MAIL_HTTP_PORT ?? 2526);

interface Message {
  to: string[];
  subject: string;
  text: string;
}

const messages: Message[] = [];

function decodeQuotedPrintable(input: string): string {
  return input
    .replace(/=\r?\n/g, "")
    .replace(/=([0-9A-F]{2})/gi, (_m, hex: string) => String.fromCharCode(parseInt(hex, 16)));
}

function parseMessage(raw: string, to: string[]): Message {
  const split = raw.search(/\r?\n\r?\n/);
  const head = split < 0 ? raw : raw.slice(0, split);
  const body = split < 0 ? "" : raw.slice(split).replace(/^\r?\n\r?\n/, "");
  const unfolded = head.replace(/\r?\n[ \t]+/g, " ");
  const header = (name: string) =>
    unfolded.match(new RegExp(`^${name}:\\s*(.*)$`, "im"))?.[1]?.trim() ?? "";
  const encoding = header("Content-Transfer-Encoding").toLowerCase();
  let text = body;
  if (encoding === "quoted-printable") text = decodeQuotedPrintable(body);
  if (encoding === "base64") text = Buffer.from(body.replace(/\s+/g, ""), "base64").toString();
  return { to, subject: header("Subject"), text };
}

createSmtp((socket) => {
  let buffer = "";
  let inData = false;
  let data = "";
  let rcpt: string[] = [];
  const reply = (line: string) => socket.write(`${line}\r\n`);
  reply("220 mail-sink ready");
  socket.on("data", (chunk) => {
    buffer += chunk.toString("latin1");
    for (;;) {
      if (inData) {
        const end = buffer.indexOf("\r\n.\r\n");
        if (end < 0) return;
        data += buffer.slice(0, end);
        buffer = buffer.slice(end + 5);
        inData = false;
        messages.push(parseMessage(data.replace(/^\./gm, ""), rcpt));
        data = "";
        reply("250 queued");
        continue;
      }
      const eol = buffer.indexOf("\r\n");
      if (eol < 0) return;
      const line = buffer.slice(0, eol);
      buffer = buffer.slice(eol + 2);
      const cmd = line.slice(0, 4).toUpperCase();
      if (cmd === "EHLO" || cmd === "HELO") reply("250 mail-sink");
      else if (cmd === "MAIL") {
        rcpt = [];
        reply("250 ok");
      } else if (cmd === "RCPT") {
        rcpt.push(line.match(/<([^>]*)>/)?.[1]?.toLowerCase() ?? "");
        reply("250 ok");
      } else if (cmd === "DATA") {
        inData = true;
        reply("354 end with a dot");
      } else if (cmd === "RSET" || cmd === "NOOP") reply("250 ok");
      else if (cmd === "QUIT") {
        reply("221 bye");
        socket.end();
      } else reply("502 not supported");
    }
  });
  socket.on("error", () => {});
}).listen(SMTP_PORT, "127.0.0.1");

createHttp((req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  res.setHeader("content-type", "application/json");
  if (url.pathname === "/health") return void res.end('{"ok":true}');
  if (url.pathname === "/messages") {
    const to = url.searchParams.get("to")?.toLowerCase();
    return void res.end(JSON.stringify(to ? messages.filter((m) => m.to.includes(to)) : messages));
  }
  res.statusCode = 404;
  res.end("{}");
}).listen(HTTP_PORT, "127.0.0.1");
