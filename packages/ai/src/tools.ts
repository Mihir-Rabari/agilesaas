import { tool, type Tool } from "ai";
import { z } from "zod";
import { TOOL_SCOPES } from "@agilesaas/config";

export { TOOL_SCOPES, type ToolScope } from "@agilesaas/config";

/** Context passed to every tool call. Extend per product via module augmentation or `extra`. */
export interface ToolContext {
  userId?: string;
  orgId?: string;
  extra?: Record<string, unknown>;
}

export interface ToolDefinition<S extends z.ZodTypeAny = z.ZodTypeAny> {
  name: string;
  description: string;
  /** Zod schema of the input. Must be a z.object for MCP compatibility. */
  schema: S;
  /**
   * OAuth scope a caller must hold, following `tools:<verb>` (see `TOOL_SCOPES`). Checked in `ToolRegistry.execute` whenever the context
   * carries `extra.scopes` (the MCP server always sets it). Required for MCP: see `assertAllScoped`. Contexts without `extra.scopes`
   * are in-process and trusted, so they skip the check.
   */
  requiredScope?: string;
  execute(input: z.infer<S>, ctx: ToolContext): Promise<unknown> | unknown;
}

/** Helper that preserves schema inference. */
export function defineTool<S extends z.ZodTypeAny>(def: ToolDefinition<S>): ToolDefinition<S> {
  return def;
}

export class ToolScopeError extends Error {
  constructor(name: string, scope: string) {
    super(`Tool ${name} requires scope: ${scope}`);
    this.name = "ToolScopeError";
  }
}

/** Thrown when a registry is exposed over MCP while some tool has no `requiredScope`. */
export class ToolUnscopedError extends Error {
  constructor(names: string[]) {
    super(`Tools exposed over MCP must declare requiredScope: ${names.join(", ")}`);
    this.name = "ToolUnscopedError";
  }
}

export class ToolNotFoundError extends Error {
  constructor(name: string) {
    super(`Unknown tool: ${name}`);
    this.name = "ToolNotFoundError";
  }
}

/**
 * Single source of truth for tools. The AI agent and the MCP server both read from the
 * same registry, so a tool is written once and exposed on both surfaces.
 */
export class ToolRegistry {
  private tools = new Map<string, ToolDefinition>();

  register(def: ToolDefinition<z.ZodTypeAny>): this {
    if (this.tools.has(def.name)) throw new Error(`Tool already registered: ${def.name}`);
    this.tools.set(def.name, def);
    return this;
  }

  has(name: string): boolean {
    return this.tools.has(name);
  }

  get(name: string): ToolDefinition | undefined {
    return this.tools.get(name);
  }

  list(): ToolDefinition[] {
    return [...this.tools.values()];
  }

  /** Names of tools that declare no `requiredScope`. */
  unscopedTools(): string[] {
    return this.list()
      .filter((d) => !d.requiredScope)
      .map((d) => d.name);
  }

  /**
   * Throw `ToolUnscopedError` if any tool lacks a `requiredScope`. Call this before exposing the
   * registry over MCP. The in-process AI path does not need it.
   */
  assertAllScoped(): this {
    const missing = this.unscopedTools();
    if (missing.length > 0) throw new ToolUnscopedError(missing);
    return this;
  }

  /** Validate input against the tool schema, then run it. Throws ZodError on bad input. */
  async execute(name: string, input: unknown, ctx: ToolContext = {}): Promise<unknown> {
    const def = this.tools.get(name);
    if (!def) throw new ToolNotFoundError(name);
    const scopes = ctx.extra?.scopes;
    if (scopes !== undefined) {
      // Fail closed: a tool with no requiredScope is not callable by a scoped (MCP) caller.
      if (!def.requiredScope) throw new ToolScopeError(name, "(none declared)");
      const held = Array.isArray(scopes) ? scopes : [];
      if (!held.includes(def.requiredScope)) throw new ToolScopeError(name, def.requiredScope);
    }
    const parsed = def.schema.parse(input);
    return def.execute(parsed, ctx);
  }

  /** Adapt to the Vercel AI SDK `tools` option. */
  toAiTools(ctx: ToolContext = {}): Record<string, Tool> {
    return Object.fromEntries(
      this.list().map((def) => [
        def.name,
        tool({
          description: def.description,
          inputSchema: def.schema,
          execute: async (input: unknown) => def.execute(input, ctx),
        }),
      ]),
    );
  }
}

/** Example tools used by the example agent and the MCP server. */
export function registerExampleTools(registry: ToolRegistry): ToolRegistry {
  return registry
    .register(
      defineTool({
        name: "get_current_time",
        description: "Get the current date and time in ISO 8601 format (UTC).",
        schema: z.object({}),
        requiredScope: TOOL_SCOPES.read,
        execute: () => ({ now: new Date().toISOString() }),
      }),
    )
    .register(
      defineTool({
        name: "add_numbers",
        description: "Add two numbers and return the sum.",
        schema: z.object({ a: z.number(), b: z.number() }),
        requiredScope: TOOL_SCOPES.read,
        execute: ({ a, b }) => ({ sum: a + b }),
      }),
    );
}
