const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(input: string): string {
  return input.replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);
}

/** Strip control characters (except \n and \t) and trim. */
export function sanitizeText(input: string, maxLength = 10_000): string {
  let out = "";
  for (const ch of input) {
    const c = ch.charCodeAt(0);
    const isControl = (c < 32 && c !== 9 && c !== 10) || c === 127;
    if (!isControl) out += ch;
  }
  return out.trim().slice(0, maxLength);
}

/** Only allow http(s) and relative URLs. Returns undefined for javascript:, data:, etc. */
export function safeUrl(input: string): string | undefined {
  const trimmed = input.trim();
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return trimmed;
  try {
    const u = new URL(trimmed);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}
