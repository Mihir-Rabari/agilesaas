import type { Logger } from "pino";

interface ProcessLike {
  on(event: string, listener: (arg: unknown) => void): unknown;
}

export interface ErrorHandlerOptions {
  /** Defaults to `process`. */
  target?: ProcessLike;
  /** Defaults to `process.exit`. Called with code 1 after the error is logged. */
  exit?: (code: number) => void;
}

const INSTALLED = Symbol.for("agilesaas.observability.errorHandlers");

/**
 * Log uncaught exceptions and unhandled rejections as structured `fatal` lines (with the trace id of
 * the active span, if any) and exit with code 1, which is what Node does by default. ECS then
 * replaces the task. Safe to call more than once.
 */
export function installProcessErrorHandlers(logger: Logger, opts: ErrorHandlerOptions = {}): void {
  const target = opts.target ?? process;
  const marked = target as unknown as Record<symbol, boolean>;
  if (marked[INSTALLED]) return;
  marked[INSTALLED] = true;
  const exit = opts.exit ?? ((code: number) => process.exit(code));

  const fail = (event: string, err: unknown) => {
    logger.fatal({ err: toError(err), event }, "process error");
    // A short timer lets buffered output drain before exiting.
    logger.flush?.();
    setTimeout(() => exit(1), 100);
  };
  target.on("uncaughtException", (err) => fail("uncaughtException", err));
  target.on("unhandledRejection", (reason) => fail("unhandledRejection", reason));
}

function toError(err: unknown): Error {
  return err instanceof Error ? err : new Error(typeof err === "string" ? err : "non-error thrown");
}

export interface RequestErrorInfo {
  path: string;
  method: string;
}

export interface RequestErrorContext {
  routerKind?: string;
  routePath?: string;
  routeType?: string;
}

/** Log an error from a request handler. Matches the shape of Next.js `onRequestError`. */
export function logRequestError(
  logger: Logger,
  error: unknown,
  request: RequestErrorInfo,
  context: RequestErrorContext = {},
): void {
  logger.error(
    {
      err: toError(error),
      method: request.method,
      path: request.path.split("?")[0],
      routePath: context.routePath,
      routeType: context.routeType,
    },
    "request error",
  );
}
