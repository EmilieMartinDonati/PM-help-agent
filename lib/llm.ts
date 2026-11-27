import { groq } from "@ai-sdk/groq";
import { mistral } from "@ai-sdk/mistral";
import type { generateText, LanguageModel } from "ai";

/*
 * Picks the LLM from the keys in the environment: Groq first, then Mistral.
 * - GROQ_MODEL (default openai/gpt-oss-20b). Groq only enforces a JSON schema
 *   on gpt-oss, Qwen and Muse models; Llama models (e.g. llama-3.3-70b-versatile)
 *   fall back to plain JSON mode, still validated by zod afterwards.
 * - STORY_MODEL (default openai/gpt-oss-120b): user stories only.
 * - MISTRAL_MODEL (default mistral-small-latest). Needs pay-as-you-go billing.
 *
 * Not marked server-only so scripts (scripts/eval-triage.mts) can use it; it
 * only reads server-side environment variables.
 */

export interface ResolvedModel {
  /** "groq/openai/gpt-oss-20b", for logs and cost tracking. */
  label: string;
  model: LanguageModel;
  providerOptions?: Parameters<typeof generateText>[0]["providerOptions"];
  /** For models without schema-constrained output: describe the schema in the prompt instead. */
  schemaInPrompt: boolean;
}

function groqModel(id: string, reasoningEffort: "low" | "medium" | "high"): ResolvedModel {
  const enforcesSchema = /^(openai\/gpt-oss|qwen\/|meta-models\/)/.test(id);
  return {
    label: `groq/${id}`,
    model: groq(id),
    providerOptions: {
      groq: {
        structuredOutputs: enforcesSchema,
        ...(id.startsWith("openai/gpt-oss") ? { reasoningEffort } : {}),
      },
    },
    schemaInPrompt: !enforcesSchema,
  };
}

function mistralModel(): ResolvedModel {
  const id = process.env.MISTRAL_MODEL || "mistral-small-latest";
  return { label: `mistral/${id}`, model: mistral(id), schemaInPrompt: false };
}

export function resolveModel(): ResolvedModel | null {
  if (process.env.GROQ_API_KEY) return groqModel(process.env.GROQ_MODEL || "openai/gpt-oss-20b", "low");
  if (process.env.MISTRAL_API_KEY) return mistralModel();
  return null;
}

/**
 * For the user stories: few calls (one per accepted evolution) but inference
 * and writing, so a bigger model with more reasoning.
 * STORY_MODEL (default openai/gpt-oss-120b).
 */
export function resolveStoryModel(): ResolvedModel | null {
  if (process.env.GROQ_API_KEY) return groqModel(process.env.STORY_MODEL || "openai/gpt-oss-120b", "medium");
  if (process.env.MISTRAL_API_KEY) return mistralModel();
  return null;
}

export function isLlmConfigured(): boolean {
  return resolveModel() !== null;
}
