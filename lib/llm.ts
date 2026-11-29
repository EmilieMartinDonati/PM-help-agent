import { groq } from "@ai-sdk/groq";
import { mistral } from "@ai-sdk/mistral";
import type { generateText, LanguageModel } from "ai";

/*
 * Picks the LLM from the keys in the environment: Groq first, then Mistral.
 * - GROQ_MODEL (default openai/gpt-oss-20b). Groq only enforces a JSON schema
 *   on gpt-oss, Qwen and Muse models; Llama models (e.g. llama-3.3-70b-versatile)
 *   fall back to plain JSON mode, still validated by zod afterwards.
 * - GROUPING_MODEL and RICE_MODEL (default GROQ_MODEL): the two calls of the
 *   evolutions analysis, so each step can get its own model.
 * - STORY_MODEL (default openai/gpt-oss-120b): user stories only.
 * - MISTRAL_MODEL (default mistral-small-latest). Needs pay-as-you-go billing.
 *
 * Not marked server-only so scripts (scripts/evals/eval-triage.mts) can use it; it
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

const defaultGroqId = () => process.env.GROQ_MODEL || "openai/gpt-oss-20b";

export function resolveModel(): ResolvedModel | null {
  if (process.env.GROQ_API_KEY) return groqModel(defaultGroqId(), "low");
  if (process.env.MISTRAL_API_KEY) return mistralModel();
  return null;
}

/** Evolutions analysis, call 1: grouping the requests. GROUPING_MODEL (default: GROQ_MODEL). */
export function resolveGroupingModel(): ResolvedModel | null {
  if (process.env.GROQ_API_KEY) return groqModel(process.env.GROUPING_MODEL || defaultGroqId(), "low");
  if (process.env.MISTRAL_API_KEY) return mistralModel();
  return null;
}

/** Evolutions analysis, call 2: the RICE signals of each group. RICE_MODEL (default: GROQ_MODEL). */
export function resolveRiceModel(): ResolvedModel | null {
  if (process.env.GROQ_API_KEY) return groqModel(process.env.RICE_MODEL || defaultGroqId(), "low");
  if (process.env.MISTRAL_API_KEY) return mistralModel();
  return null;
}

/** One model per step of the evolutions analysis. */
export interface AnalysisModels {
  grouping: ResolvedModel;
  rice: ResolvedModel;
}

export function resolveAnalysisModels(): AnalysisModels | null {
  const grouping = resolveGroupingModel();
  const rice = resolveRiceModel();
  return grouping && rice ? { grouping, rice } : null;
}

/** For runs and logs: "groq/x", or "regroupement groq/x · RICE groq/y" when they differ. */
export function analysisModelsLabel(models: AnalysisModels | null): string | null {
  if (!models) return null;
  return models.grouping.label === models.rice.label ? models.grouping.label : `regroupement ${models.grouping.label} · RICE ${models.rice.label}`;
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
