import type { Database, Json } from "@/lib/supabase/database.types";

/* Types and labels of the LLM call log, safe for client components. */

export type LlmUsageKind = Database["public"]["Tables"]["llm_calls"]["Row"]["usage"];

export const USAGE_LABELS: Record<LlmUsageKind, string> = {
  triage: "Tri des feedbacks",
  analysis: "Analyse des évolutions (ancien appel unique)",
  grouping: "Regroupement des demandes",
  rice: "Estimation RICE",
  effort: "Estimation de l'effort",
  alignment: "Alignement stratégique",
  user_stories: "Rédaction des user stories",
  user_stories_review: "Relecture des user stories",
  configuration: "Assistant de configuration",
  eval_triage: "Évaluation du tri",
  eval_analysis: "Évaluation de l'analyse",
  eval_grouping: "Évaluation du regroupement",
  eval_rice: "Évaluation du RICE",
  eval_effort: "Évaluation de l'effort",
};

export interface LlmCallContext {
  usage: LlmUsageKind;
  /** Label of lib/llm.ts, e.g. "groq/openai/gpt-oss-20b". */
  model: string;
  /** Free details, e.g. { items: 20 } (feedbacks in the batch) for unit costs. */
  metadata?: Record<string, Json>;
}

export interface LlmCallRecord {
  usage: LlmUsageKind;
  model: string;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  success: boolean;
  error: string | null;
  metadata: Record<string, Json>;
}

