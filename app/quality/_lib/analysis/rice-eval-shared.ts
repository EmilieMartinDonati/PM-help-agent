import {
  CONFIDENCE_SCALE,
  EFFORT_SCALE,
  IMPACT_SCALE,
} from "@/app/evolutions/_lib/rice";

/* Types and scales of the RICE evaluation, light enough for the dashboard (client). */

export type RiceField = "impact" | "confidence" | "effort";
export const RICE_FIELDS: RiceField[] = ["impact", "confidence", "effort"];
/**
 * Measured too, for comparison: the impact the LLM gives directly (its own
 * overall judgement), against the same reference as the computed impact.
 */
export type MeasuredField = RiceField | "impactLlm";
export const MEASURED_FIELDS: MeasuredField[] = [...RICE_FIELDS, "impactLlm"];
export type SignalField = "blocking" | "frequency" | "breadth" | "clarity";
export const SIGNAL_FIELDS: SignalField[] = [
  "blocking",
  "frequency",
  "breadth",
  "clarity",
];

export const SCALES: Record<
  MeasuredField,
  readonly { value: number; label: string }[]
> = {
  impact: IMPACT_SCALE,
  confidence: CONFIDENCE_SCALE,
  effort: EFFORT_SCALE,
  impactLlm: IMPACT_SCALE,
};

export interface FieldSummary {
  /** Topic × run values measured (a topic the model did not find in a run is missing). */
  measured: number;
  missing: number;
  /** Share equal to the golden value. */
  exact: number;
  /** Share at most one step away. */
  withinOne: number;
  /** Mean distance to the golden value, in steps of the scale. */
  meanSteps: number;
  /** Mean share of runs giving the most frequent value of each topic. */
  stability: number;
}

export interface TopicRice {
  topic: string;
  label: string;
  golden: Record<RiceField, number> & { signals: Record<SignalField, string> };
  /** One entry per run; null = the topic was not found in that run. impactLlm is missing in older results. */
  values: Record<RiceField, (number | null)[]> & {
    impactLlm?: (number | null)[];
  };
  signals: (Record<SignalField, string> | null)[];
}

export interface RiceEvalResult {
  model: string;
  runs: number;
  durationMs: number;
  inputTokens: number;
  outputTokens: number;
  /** impactLlm: missing in results recorded before the comparison existed. */
  fields: Record<RiceField, FieldSummary> & { impactLlm?: FieldSummary };
  /** Share of signals equal to the golden ones. */
  signals: Record<SignalField, number>;
  topics: TopicRice[];
}

export const stepOf = (field: MeasuredField, value: number) =>
  SCALES[field].findIndex((s) => s.value === value);
