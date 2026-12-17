import { createAmazonBedrock } from "@ai-sdk/amazon-bedrock";
import type { LanguageModelV1 } from "ai";

export interface ModelConfig {
  provider: "bedrock" | "none";
  model: string;
  region?: string;
}

/** Providers are selected by config so products can swap vendors without touching agents. */
export type ModelFactory = (config: ModelConfig) => LanguageModelV1;

const factories = new Map<string, ModelFactory>([
  [
    "bedrock",
    (config) =>
      // Uses the AWS default credential chain (ECS task role in production).
      createAmazonBedrock({ region: config.region })(config.model),
  ],
]);

/** Register an additional provider, for example OpenAI or Anthropic direct. */
export function registerModelProvider(name: string, factory: ModelFactory): void {
  factories.set(name, factory);
}

export function resolveModel(config: ModelConfig): LanguageModelV1 {
  const factory = factories.get(config.provider);
  if (!factory) throw new Error(`AI provider "${config.provider}" is not configured`);
  return factory(config);
}
