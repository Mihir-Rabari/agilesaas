import pino, { type Logger, type LoggerOptions } from "pino";
import { getTraceContext } from "./trace-context";

export type { Logger };

const REDACT_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  "*.password",
  "*.token",
  "*.secret",
  "*.apiKey",
];

export interface LoggerConfig {
  service?: string;
  level?: string;
  pretty?: boolean;
}

export function createLogger(
  config: LoggerConfig = {},
  destination?: pino.DestinationStream,
): Logger {
  const options: LoggerOptions = {
    level: config.level ?? process.env.LOG_LEVEL ?? "info",
    base: { service: config.service ?? process.env.SERVICE_NAME ?? "agilesaas" },
    redact: { paths: REDACT_PATHS, censor: "[REDACTED]" },
    // Emit the level name so CloudWatch metric filters can match { $.level = "error" }.
    formatters: { level: (label) => ({ level: label }) },
    // Adds trace_id and span_id when a span is active, so a log line links to its X-Ray trace.
    mixin: () => ({ ...getTraceContext() }),
    timestamp: pino.stdTimeFunctions.isoTime,
  };
  return destination ? pino(options, destination) : pino(options);
}
