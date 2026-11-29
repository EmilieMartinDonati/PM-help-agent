import { groq } from "@ai-sdk/groq";
import { mistral } from "@ai-sdk/mistral";
import { openai } from "@ai-sdk/openai";
import type { generateText, LanguageModel } from "ai";

/*
 * Picks the LLM of each step from the environment, so each step can run on
 * its own provider and model:
 *
 *   step        provider              model
 *   triage      TRIAGE_PROVIDER       <PROVIDER>_TRIAGE_MODEL
 *   grouping    GROUPING_PROVIDER     <PROVIDER>_GROUPING_MODEL   (bugs, questions, opinions, requests)
 *   rice        RICE_PROVIDER         <PROVIDER>_RICE_MODEL       ("Estimer": impact, confidence)
 *   effort      EFFORT_PROVIDER       <PROVIDER>_EFFORT_MODEL     ("Estimer": the effort size)
 *   story       STORY_PROVIDER        <PROVIDER>_STORY_MODEL      (user stories)
 *   alignment   ALIGNMENT_PROVIDER    <PROVIDER>_ALIGNMENT_MODEL  (strategic alignment)
 *   default     LLM_PROVIDER          <PROVIDER>_MODEL            (configuration agent)
 *
 * <PROVIDER> is GROQ, OPENAI or MISTRAL. A step without its own provider
 * takes LLM_PROVIDER, then the first key found (Groq, OpenAI, Mistral); a
 * provider without its key is skipped. A step without its own model takes
 * <PROVIDER>_MODEL, then the provider's default (Groq openai/gpt-oss-20b, and
 * openai/gpt-oss-120b for the stories; OpenAI gpt-6.1-terra; Mistral
 * mistral-small-latest). The older GROUPING_MODEL, RICE_MODEL and STORY_MODEL
 * still work as Groq models.
 *
 * Groq only enforces a JSON schema on gpt-oss, Qwen and Muse models; Llama
 * models fall back to plain JSON mode, still validated by zod afterwards.
 * OpenAI enforces it (strict structured outputs). Mistral needs pay-as-you-go
 * billing.
 *
 * Not marked server-only so scripts (scripts/evals/*) can use it; it only
 * reads server-side environment variables.
 */

export interface ResolvedModel {
  /** "groq/openai/gpt-oss-20b", for logs and cost tracking. */
  label: string;
  model: LanguageModel;
  providerOptions?: Parameters<typeof generateText>[0]["providerOptions"];
  /** For models without schema-constrained output: describe the schema in the prompt instead. */
  schemaInPrompt: boolean;
}

export type Provider = "groq" | "openai" | "mistral";
export type LlmStep = "triage" | "grouping" | "rice" | "effort" | "story" | "alignment" | "default";

const PROVIDERS: Provider[] = ["groq", "openai", "mistral"];
const KEY: Record<Provider, string> = { groq: "GROQ_API_KEY", openai: "OPENAI_API_KEY", mistral: "MISTRAL_API_KEY" };
const DEFAULT_MODEL: Record<Provider, Partial<Record<LlmStep, string>> & { default: string }> = {
  groq: { default: "openai/gpt-oss-20b", story: "openai/gpt-oss-120b" },
  openai: { default: "gpt-6.1-terra" },
  mistral: { default: "mistral-small-latest" },
};
/** The stories infer and write: more reasoning. */
const EFFORT: Record<LlmStep, "low" | "medium"> = { triage: "low", grouping: "low", rice: "low", effort: "low", story: "medium", alignment: "low", default: "low" };

const env = (name: string) => process.env[name]?.trim() || undefined;
const hasKey = (provider: Provider) => Boolean(env(KEY[provider]));
const asProvider = (value: string | undefined) => PROVIDERS.find((p) => p === value?.toLowerCase());

/** The provider of a step: its own, then LLM_PROVIDER, then the first key found. */
export function providerFor(step: LlmStep): Provider | null {
  const own = step === "default" ? undefined : asProvider(env(`${step.toUpperCase()}_PROVIDER`));
  const wanted = [own, asProvider(env("LLM_PROVIDER"))].find((p) => p && hasKey(p));
  return wanted ?? PROVIDERS.find(hasKey) ?? null;
}

/** The model id of a step on a provider: <PROVIDER>_<STEP>_MODEL, then <PROVIDER>_MODEL, then the default. */
export function modelIdFor(provider: Provider, step: LlmStep): string {
  const P = provider.toUpperCase();
  const own = step === "default" ? undefined : env(`${P}_${step.toUpperCase()}_MODEL`);
  // Before the per-provider names: GROUPING_MODEL, RICE_MODEL, STORY_MODEL were Groq models.
  const legacy = provider === "groq" && (step === "grouping" || step === "rice" || step === "story") ? env(`${step.toUpperCase()}_MODEL`) : undefined;
  return own ?? legacy ?? env(`${P}_MODEL`) ?? DEFAULT_MODEL[provider][step] ?? DEFAULT_MODEL[provider].default;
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

/** OpenAI enforces the JSON schema (strict structured outputs, on by default in @ai-sdk/openai). */
function openaiModel(id: string, reasoningEffort: "low" | "medium" | "high"): ResolvedModel {
  return { label: `openai/${id}`, model: openai(id), providerOptions: { openai: { reasoningEffort } }, schemaInPrompt: false };
}

function mistralModel(id: string): ResolvedModel {
  return { label: `mistral/${id}`, model: mistral(id), schemaInPrompt: false };
}

/** The provider and model of a step, or null without any key. */
export function resolveStep(step: LlmStep): ResolvedModel | null {
  const provider = providerFor(step);
  if (!provider) return null;
  const id = modelIdFor(provider, step);
  if (provider === "groq") return groqModel(id, EFFORT[step]);
  if (provider === "openai") return openaiModel(id, EFFORT[step]);
  return mistralModel(id);
}

/** Everything else: the configuration agent, and the fallback of the user stories. */
export const resolveModel = () => resolveStep("default");
/** The strategic alignment of the evolutions. */
export const resolveAlignmentModel = () => resolveStep("alignment");
/** The triage of new feedbacks. */
export const resolveTriageModel = () => resolveStep("triage");
/** The grouping into topics, every nature (requests included). */
export const resolveGroupingModel = () => resolveStep("grouping");
/** The RICE signals ("Estimer"). */
export const resolveRiceModel = () => resolveStep("rice");
/** The effort size ("Estimer"), a call of its own. */
export const resolveEffortModel = () => resolveStep("effort");

/** One model per step of the evolutions analysis. */
export interface AnalysisModels {
  grouping: ResolvedModel;
  rice: ResolvedModel;
  effort: ResolvedModel;
}

export function resolveAnalysisModels(): AnalysisModels | null {
  const grouping = resolveGroupingModel();
  const rice = resolveRiceModel();
  const effort = resolveEffortModel();
  return grouping && rice && effort ? { grouping, rice, effort } : null;
}

/** For runs and logs: "groq/x", or "regroupement groq/x · RICE groq/y · effort groq/z" when they differ. */
export function analysisModelsLabel(models: AnalysisModels | null): string | null {
  if (!models) return null;
  const { grouping, rice, effort } = models;
  if (grouping.label === rice.label && rice.label === effort.label) return grouping.label;
  return `regroupement ${grouping.label} · RICE ${rice.label} · effort ${effort.label}`;
}

/** The user stories: few calls (one per accepted evolution) but inference and writing. */
export const resolveStoryModel = () => resolveStep("story");

export function isLlmConfigured(): boolean {
  return PROVIDERS.some(hasKey);
}
