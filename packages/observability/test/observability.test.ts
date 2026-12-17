import { describe, expect, it } from "vitest";
import { Writable } from "node:stream";
import { createLogger, getRequestId, initTelemetry, liveness, readiness } from "../src";

describe("logger", () => {
  it("redacts secrets", () => {
    let out = "";
    const dest = new Writable({
      write(chunk, _e, cb) {
        out += chunk.toString();
        cb();
      },
    });
    createLogger({ service: "t", level: "info" }, dest).info(
      { user: { password: "hunter2" } },
      "hi",
    );
    const line = JSON.parse(out);
    expect(line.service).toBe("t");
    expect(line.user.password).toBe("[REDACTED]");
  });
});

describe("request id", () => {
  it("reuses valid ids and replaces bad ones", () => {
    expect(getRequestId(new Headers({ "x-request-id": "abc12345" }))).toBe("abc12345");
    expect(getRequestId({ "x-request-id": "bad id!" })).not.toBe("bad id!");
    expect(getRequestId({})).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe("health", () => {
  it("liveness is 200", async () => {
    expect(liveness().status).toBe(200);
  });
  it("readiness is 200 when all pass and 503 when one fails", async () => {
    expect((await readiness({ db: async () => true })).status).toBe(200);
    const bad = await readiness({
      db: async () => true,
      redis: async () => {
        throw new Error("down");
      },
    });
    expect(bad.status).toBe(503);
    const body = await bad.json();
    expect(body.checks.redis).toEqual({ ok: false, detail: "down" });
  });
});

describe("telemetry", () => {
  it("is a no-op without endpoint", async () => {
    await expect(initTelemetry({ serviceName: "x" })()).resolves.toBeUndefined();
  });
});
