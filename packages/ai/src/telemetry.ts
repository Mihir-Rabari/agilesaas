import { OpenTelemetry } from "@ai-sdk/otel";
import { registerTelemetry } from "ai";

/**
 * Telemetry settings passed to every AI SDK call made by the agent. Prompts, tool arguments and
 * model output can hold personal data, so they stay out of spans. The spans keep the model id,
 * token counts and timings.
 */
export const AI_TELEMETRY = {
  isEnabled: true,
  recordInputs: false,
  recordOutputs: false,
} as const;

let registered = false;

/**
 * Send AI SDK spans to the global OpenTelemetry tracer provider. Call once at startup, after the
 * provider exists. Without a provider the spans are no-ops.
 */
export function registerAiTelemetry(): void {
  if (registered) return;
  registered = true;
  registerTelemetry(new OpenTelemetry());
}
