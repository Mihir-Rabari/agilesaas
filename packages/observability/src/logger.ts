import pino, { type Logger, type LoggerOptions } from "pino";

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
    timestamp: pino.stdTimeFunctions.isoTime,
  };
  return destination ? pino(options, destination) : pino(options);
}
