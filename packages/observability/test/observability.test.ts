import { afterEach, describe, expect, it } from "vitest";
import { Writable } from "node:stream";
import { SpanStatusCode, trace } from "@opentelemetry/api";
import type { ReadableSpan, SpanExporter } from "@opentelemetry/sdk-trace";
import {
  createLogger,
  getRequestId,
  getTraceContext,
  initTelemetry,
  installProcessErrorHandlers,
  liveness,
  logRequestError,
  readiness,
  toXRayTraceId,
  traceHttp,
  xrayIdGenerator,
} from "../src";

function capture() {
  const lines: string[] = [];
  const dest = new Writable({
    write(chunk, _e, cb) {
      lines.push(chunk.toString());
      cb();
    },
  });
  return { dest, lines, last: () => JSON.parse(lines[lines.length - 1] ?? "{}") };
}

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

/** Keeps exported spans. InMemorySpanExporter clears them on shutdown, which flushes the batch. */
function collector() {
  const spans: ReadableSpan[] = [];
  const exporter: SpanExporter = {
    export(batch, done) {
      spans.push(...batch);
      done({ code: 0 });
    },
    shutdown: async () => {},
  };
  return { spans, exporter };
}

const dump = (spans: ReadableSpan[]) =>
  JSON.stringify(spans.map((s) => ({ s: s.status, a: s.attributes, e: s.events })));

describe("postgres tracing", () => {
  // Each test starts its own SDK. Drop the previous global provider so the new one registers.
  afterEach(() => trace.disable());

  it("records a query span with the SQL text and without bound values", async () => {
    const c = collector();
    const shutdown = initTelemetry({
      serviceName: "t",
      endpoint: "http://127.0.0.1:1",
      traceExporter: c.exporter,
    });
    const secret = "param-value-that-must-not-leak";
    try {
      // Import after the SDK starts so the instrumentation can patch the driver.
      const { default: pg } = await import("pg");
      const client = new pg.Client({ host: "127.0.0.1", port: 1 });
      await client.connect().catch(() => undefined);
      await client.query("select $1::text as v", [secret]).catch(() => undefined);
    } finally {
      await shutdown();
    }
    const query = c.spans.find((s) => s.name.startsWith("pg.query"));
    expect(query?.attributes["db.system.name"]).toBe("postgresql");
    expect(query?.attributes["db.query.text"]).toBe("select $1::text as v");
    expect(dump(c.spans)).not.toContain(secret);
  });

  it("cuts Drizzle query params from span status and exception events", async () => {
    const c = collector();
    const shutdown = initTelemetry({
      serviceName: "t",
      endpoint: "http://127.0.0.1:1",
      traceExporter: c.exporter,
    });
    const err = new Error('Failed query: select * from "user" where email = $1\nparams: a@b.co');
    trace.getTracer("lib").startActiveSpan("db findOne user", (span) => {
      span.recordException(err);
      span.setStatus({ code: SpanStatusCode.ERROR, message: err.message });
      span.end();
    });
    await shutdown();
    expect(c.spans).toHaveLength(1);
    expect(dump(c.spans)).not.toContain("a@b.co");
    expect(c.spans[0]?.status.message).toBe(
      'Failed query: select * from "user" where email = $1\nparams: [redacted]',
    );
  });
});

describe("log and trace correlation", () => {
  it("emits the level name and no trace fields without an active span", () => {
    const c = capture();
    createLogger({ service: "t", level: "info" }, c.dest).error("boom");
    const line = c.last();
    expect(line.level).toBe("error");
    expect(line.trace_id).toBeUndefined();
    expect(line.span_id).toBeUndefined();
  });

  it("adds trace_id and span_id of the active span to every log line", async () => {
    const shutdown = initTelemetry({ serviceName: "t", endpoint: "http://127.0.0.1:1" });
    try {
      const c = capture();
      const logger = createLogger({ service: "t", level: "info" }, c.dest);
      await trace.getTracer("test").startActiveSpan("work", async (span) => {
        const ctx = span.spanContext();
        logger.info("inside");
        await Promise.resolve();
        logger.error("inside after await");
        expect(c.lines).toHaveLength(2);
        for (const raw of c.lines) {
          const line = JSON.parse(raw);
          expect(line.trace_id).toBe(ctx.traceId);
          expect(line.span_id).toBe(ctx.spanId);
        }
        expect(getTraceContext().trace_id).toBe(ctx.traceId);
        // Trace ids are X-Ray compatible: they start with the current epoch seconds.
        expect(Number.parseInt(ctx.traceId.slice(0, 8), 16)).toBeGreaterThan(
          Date.now() / 1000 - 60,
        );
      });
      logger.info("outside");
      expect(c.last().trace_id).toBeUndefined();
    } finally {
      await shutdown();
    }
  });

  it("generates X-Ray shaped ids", () => {
    const id = xrayIdGenerator.generateTraceId();
    expect(id).toMatch(/^[0-9a-f]{32}$/);
    expect(xrayIdGenerator.generateSpanId()).toMatch(/^[0-9a-f]{16}$/);
    expect(toXRayTraceId("5759e988bd862e3fe1be46a994272793")).toBe(
      "1-5759e988-bd862e3fe1be46a994272793",
    );
  });
});

describe("error tracking", () => {
  it("logs uncaught exceptions and rejections as fatal and exits once installed", async () => {
    const { EventEmitter } = await import("node:events");
    const target = new EventEmitter();
    const exits: number[] = [];
    const c = capture();
    const logger = createLogger({ service: "t", level: "info" }, c.dest);
    installProcessErrorHandlers(logger, { target, exit: (code) => exits.push(code) });
    installProcessErrorHandlers(logger, { target, exit: (code) => exits.push(code) });
    expect(target.listenerCount("uncaughtException")).toBe(1);

    target.emit("uncaughtException", new Error("kaboom"));
    target.emit("unhandledRejection", "plain string");
    await new Promise((r) => setTimeout(r, 200));

    const [first, second] = c.lines.map((l) => JSON.parse(l));
    expect(first.level).toBe("fatal");
    expect(first.event).toBe("uncaughtException");
    expect(first.err.message).toBe("kaboom");
    expect(second.event).toBe("unhandledRejection");
    expect(second.err.message).toBe("plain string");
    expect(exits).toEqual([1, 1]);
  });

  it("logs request errors with the trace id and strips the query string", async () => {
    const shutdown = initTelemetry({ serviceName: "t", endpoint: "http://127.0.0.1:1" });
    try {
      const c = capture();
      const logger = createLogger({ service: "t", level: "info" }, c.dest);
      await trace.getTracer("test").startActiveSpan("req", async (span) => {
        logRequestError(
          logger,
          new Error("bad"),
          { method: "GET", path: "/a?token=secret" },
          {
            routePath: "/a",
          },
        );
        const line = c.last();
        expect(line.level).toBe("error");
        expect(line.path).toBe("/a");
        expect(line.err.message).toBe("bad");
        expect(line.trace_id).toBe(span.spanContext().traceId);
      });
    } finally {
      await shutdown();
    }
  });
});

describe("traceHttp", () => {
  it("runs the handler in a span that ends on close and logs carry its trace id", async () => {
    const shutdown = initTelemetry({ serviceName: "t", endpoint: "http://127.0.0.1:1" });
    try {
      const { EventEmitter } = await import("node:events");
      const emitter = new EventEmitter();
      const res = {
        statusCode: 500,
        once: (event: "close", l: () => void) => emitter.once(event, l),
      };
      const c = capture();
      const logger = createLogger({ service: "t", level: "info" }, c.dest);
      await traceHttp({ method: "GET", path: "/x" }, res, async () => {
        await Promise.resolve();
        logger.info("in handler");
      });
      expect(c.last().trace_id).toMatch(/^[0-9a-f]{32}$/);
      emitter.emit("close");
    } finally {
      await shutdown();
    }
  });
});
