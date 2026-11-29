/*
 * Versioned evaluation of the analysis: types and labels, light enough for
 * the dashboard (client). The computation is in version-eval.ts; the scoring
 * of impact, confidence and effort is here (rescoreResult), so stored
 * evaluations are scored again on read when it changes.
 */

import {
  CONFIDENCE_SCALE,
  EFFORT_SCALE,
  IMPACT_SCALE,
} from "@/app/evolutions/_lib/rice";

export const METRICS = [
  "grouping",
  "reach",
  "impact",
  "confidence",
  "effort",
] as const;
export type Metric = (typeof METRICS)[number];

export const METRIC_LABELS: Record<Metric, string> = {
  grouping: "Regroupement",
  reach: "Reach",
  impact: "Impact",
  confidence: "Confiance",
  effort: "Effort",
};

export const METRIC_HINTS: Record<Metric, string> = {
  grouping:
    "Part des demandes mal rattachées : rattachées au mauvais besoin, ou oubliées.",
  reach:
    "Écart moyen entre le nombre de demandes trouvées pour un besoin et le nombre attendu.",
  impact:
    "Erreur moyenne sur les besoins trouvés : 0 si l'impact est celui de la référence, ½ à un cran près, 1 au-delà.",
  confidence:
    "Erreur moyenne sur les besoins trouvés : 0 si la confiance est celle de la référence, ½ à un cran près, 1 au-delà.",
  effort:
    "Erreur moyenne sur les besoins trouvés : 0 si l'effort est celui de la référence, ½ à une taille près, 1 au-delà.",
};

/* ---------- Scoring of impact, confidence, effort ---------- */

/** The scoring of RICE values: a version of it is kept with each stored result. */
export const RICE_SCORING = 2;

export type RiceField = "impact" | "confidence" | "effort";
const SCALES: Record<RiceField, readonly { value: number }[]> = {
  impact: IMPACT_SCALE,
  confidence: CONFIDENCE_SCALE,
  effort: EFFORT_SCALE,
};

/** Notches between two values of a scale (0 = same). */
export function notches(field: RiceField, a: number, b: number): number {
  const scale = SCALES[field];
  const i = scale.findIndex((s) => s.value === a);
  const j = scale.findIndex((s) => s.value === b);
  return i < 0 || j < 0 ? (a === b ? 0 : scale.length) : Math.abs(i - j);
}

/**
 * Error on one need: 0 = the reference's value, ½ = one notch away (two
 * people would often disagree that much), 1 = further. null = the need was
 * not found: counted in Regroupement and Reach, not here (no double penalty).
 */
export function valueError(
  field: RiceField,
  found: number | null,
  golden: number,
): number | null {
  if (found === null) return null;
  const gap = notches(field, found, golden);
  return gap === 0 ? 0 : gap === 1 ? 0.5 : 1;
}

/** Impact, confidence and effort of one run: mean error over the needs found in it. */
export function riceErrors(
  needs: NeedResult[],
  run: number,
): Record<RiceField, number> {
  const mean = (field: RiceField) => {
    const errors = needs
      .map((n) =>
        n.runs[run]
          ? valueError(field, n.runs[run]![field], n.golden[field])
          : null,
      )
      .filter((e): e is number => e !== null);
    // Nothing found: nothing to compare, the run is wrong on everything.
    return errors.length
      ? errors.reduce((a, b) => a + b, 0) / errors.length
      : 1;
  };
  return {
    impact: mean("impact"),
    confidence: mean("confidence"),
    effort: mean("effort"),
  };
}

function summarize(values: number[]): MetricSummary {
  return {
    mean: values.reduce((a, b) => a + b, 0) / values.length,
    min: Math.min(...values),
    max: Math.max(...values),
  };
}

/** A stored result, with impact, confidence and effort scored by the current rule. */
export function rescoreResult(result: VersionEvalResult): VersionEvalResult {
  if (result.riceScoring === RICE_SCORING || result.perRun.length === 0)
    return result;
  const perRun = result.perRun.map((r, run) => ({
    ...r,
    ...riceErrors(result.needs, run),
  }));
  return {
    ...result,
    perRun,
    summary: Object.fromEntries(
      METRICS.map((m) => [m, summarize(perRun.map((r) => r[m]))]),
    ) as Record<Metric, MetricSummary>,
    riceScoring: RICE_SCORING,
  };
}

/** Everything that changes the result: a new combination = a new version. */
export interface Fingerprint {
  groupingModel: string;
  riceModel: string;
  /** Absent in versions evaluated before the effort had its own call. */
  effortModel?: string;
  /** Hashes of the prompt texts (team instructions included) and of the JSON schemas. */
  groupingPrompt: string;
  ricePrompt: string;
  groupingSchema: string;
  riceSchema: string;
  effortPrompt?: string;
  effortSchema?: string;
  /** RULES_VERSION of rice-signals.ts. */
  rulesVersion: number;
  /** Hash of the product catalog sent to the model (modules and features). */
  catalog: string;
  /** Hashes of the reference: expected values, and the messages themselves. */
  goldenNeeds: string;
  goldenFeedbacks: string;
}

/** Mean of the runs, and the spread between them. 0 = perfect, 1 = all wrong. */
export interface MetricSummary {
  mean: number;
  min: number;
  max: number;
}

/** One reference need, over the runs. null = not found in that run. */
export interface NeedResult {
  key: string;
  label: string;
  expectedRequests: number;
  golden: { impact: number; confidence: number; effort: number };
  runs: {
    requests: number | null;
    /** Evolutions the need ended up in (more than one = split). */
    evolutions: number;
    impact: number | null;
    confidence: number | null;
    effort: number | null;
    signals: {
      blocking: string;
      frequency: string;
      breadth: string;
      clarity: string;
    } | null;
  }[];
}

export interface VersionEvalResult {
  /** RICE_SCORING when it was scored (absent: the first rule, exact values only). */
  riceScoring?: number;
  /** One value per run, per metric. */
  perRun: Record<Metric, number>[];
  summary: Record<Metric, MetricSummary>;
  needs: NeedResult[];
  /** Grouping mistakes of the first run, in words. */
  mistakes: string[];
}

export type EvalMode = "llm" | "rules" | "replay";

export interface AnalysisEvalRun {
  id: string;
  status: "running" | "succeeded" | "failed";
  error: string | null;
  createdAt: string;
  finishedAt: string | null;
  versionKey: string;
  versionNumber: number;
  fingerprint: Fingerprint;
  mode: EvalMode;
  /** For a replay: the evaluation whose answers were reused. */
  replayOf: string | null;
  runs: number;
  result: VersionEvalResult | null;
  inputTokens: number;
  outputTokens: number;
  durationMs: number | null;
}

/** What changed from one version to the next, in words. */
export function describeChanges(
  previous: Fingerprint | null,
  current: Fingerprint,
): string[] {
  if (!previous) return ["Première version évaluée"];
  const changes: string[] = [];
  if (previous.groupingModel !== current.groupingModel)
    changes.push(
      `Modèle du regroupement : ${short(previous.groupingModel)} → ${short(current.groupingModel)}`,
    );
  if (previous.riceModel !== current.riceModel)
    changes.push(
      `Modèle RICE : ${short(previous.riceModel)} → ${short(current.riceModel)}`,
    );
  if (previous.effortModel !== current.effortModel)
    changes.push(
      previous.effortModel
        ? `Modèle de l'effort : ${short(previous.effortModel)} → ${short(current.effortModel ?? "")}`
        : `Effort estimé par un appel à part (${short(current.effortModel ?? "")})`,
    );
  if (previous.groupingPrompt !== current.groupingPrompt)
    changes.push("Prompt du regroupement modifié");
  if (previous.ricePrompt !== current.ricePrompt)
    changes.push("Prompt RICE modifié");
  if (previous.effortModel && previous.effortPrompt !== current.effortPrompt)
    changes.push("Prompt de l'effort modifié");
  if (previous.groupingSchema !== current.groupingSchema)
    changes.push("Schéma Zod du regroupement modifié");
  if (previous.riceSchema !== current.riceSchema)
    changes.push("Schéma Zod RICE modifié");
  if (previous.effortModel && previous.effortSchema !== current.effortSchema)
    changes.push("Schéma Zod de l'effort modifié");
  if (previous.rulesVersion !== current.rulesVersion)
    changes.push(
      `Calcul : règles v${previous.rulesVersion} → v${current.rulesVersion}`,
    );
  if (previous.catalog !== current.catalog)
    changes.push("Catalogue produit modifié");
  if (previous.goldenNeeds !== current.goldenNeeds)
    changes.push("Valeurs attendues du jeu de référence modifiées");
  if (previous.goldenFeedbacks !== current.goldenFeedbacks)
    changes.push("Messages du jeu de référence modifiés");
  return changes.length
    ? changes
    : ["Aucun changement (nouvelle mesure de la même version)"];
}

const short = (model: string) =>
  model.replace(/^groq\//, "").replace(/^openai\//, "");

/**
 * Stored answers can be replayed with the current computation only if the
 * model was asked the same things on the same messages: same schemas, same
 * reference messages, same catalog (the answers point to its ids).
 */
export function canReplay(stored: Fingerprint, current: Fingerprint): boolean {
  return (
    stored.groupingSchema === current.groupingSchema &&
    stored.riceSchema === current.riceSchema &&
    stored.effortSchema === current.effortSchema &&
    stored.goldenFeedbacks === current.goldenFeedbacks &&
    stored.catalog === current.catalog
  );
}
