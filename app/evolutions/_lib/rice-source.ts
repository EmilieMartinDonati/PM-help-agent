/*
 * Where the RICE in force comes from: the last analysis that touched the
 * evolution (evolutions.last_run_id → analysis_runs.model), and whether its
 * values are really the model's. Client-safe.
 */

/** Rationale written when the RICE call skipped a need (analysis-llm.ts mergeGroups). */
export const MISSING_ESTIMATE_RATIONALE = "Estimation non fournie par le modèle : valeurs neutres, à vérifier.";
/** Rationale written by the keyword grouping, without an LLM (heuristic-analysis.ts). */
export const RULES_RATIONALE = "Regroupement par mots-clés (tri sans LLM) : valeurs par défaut à ajuster.";

export interface RiceSource {
  /** analysis_runs.model: a model label, or "rules". null = run deleted. */
  model: string | null;
  at: string | null;
}

export type RiceOrigin = "llm" | "rules" | "missing" | "unknown";

export function riceOrigin(source: RiceSource | null, rationale: string): RiceOrigin {
  if (rationale.startsWith(MISSING_ESTIMATE_RATIONALE.slice(0, 30))) return "missing";
  if (source?.model === "rules" || rationale.startsWith(RULES_RATIONALE.slice(0, 30))) return "rules";
  if (source?.model) return "llm";
  return "unknown";
}
