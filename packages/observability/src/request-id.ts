import { randomUUID } from "node:crypto";

export const REQUEST_ID_HEADER = "x-request-id";

const VALID = /^[A-Za-z0-9._-]{8,128}$/;

/** Reuse a well-formed inbound request id, otherwise generate one. */
export function getRequestId(headers: Headers | Record<string, string | undefined>): string {
  const inbound =
    headers instanceof Headers ? headers.get(REQUEST_ID_HEADER) : headers[REQUEST_ID_HEADER];
  return inbound && VALID.test(inbound) ? inbound : randomUUID();
}
