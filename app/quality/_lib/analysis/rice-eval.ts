import type { Module } from "@/app/configuration/_lib/types";
import { effortFromSize } from "@/app/evolutions/_lib/rice";
import type { RiceSignals } from "@/app/evolutions/_lib/rice-signals";
import {
  defaultGoldenDataset,
  type GoldenDataset,
  type GoldenNeed,
} from "../golden/golden";
import { analysisModelsLabel, type AnalysisModels } from "@/lib/llm";
import { simulateAnalysis } from "./analysis-eval";
import type { RuleSet } from "../../../agent/_lib/types";

/*
 * Impact, confidence and effort against the golden dataset (golden.ts),
 * over several runs of the same analysis: how far from the reference, and how
 * stable the model is. Not server-only so the script can import it.
 */

export * from "./rice-eval-shared";
import {
  MEASURED_FIELDS,
  SIGNAL_FIELDS,
  stepOf,
  type FieldSummary,
  type MeasuredField,
  type RiceEvalResult,
  type SignalField,
  type TopicRice,
} from "./rice-eval-shared";

/** The reference values of a need: its expected impact and confidence as kept, the effort of its size. */
export function goldenFor(g: GoldenNeed): TopicRice["golden"] {
  return {
    impact: g.expectedImpact,
    confidence: g.expectedConfidence,
    effort: effortFromSize(g.effortSize),
    signals: {
      blocking: g.blocking,
      frequency: g.frequency,
      breadth: g.breadth,
      clarity: g.clarity,
    },
  };
}

export function summarize(
  topics: TopicRice[],
  measured: readonly MeasuredField[] = MEASURED_FIELDS,
): Pick<RiceEvalResult, "fields" | "signals"> {
  const fields = {} as Record<MeasuredField, FieldSummary>;
  for (const field of measured) {
    // The LLM's direct impact is compared with the same reference as the computed one.
    const goldenField = field === "impactLlm" ? "impact" : field;
    let measured = 0,
      missing = 0,
      exact = 0,
      withinOne = 0,
      steps = 0;
    const stabilities: number[] = [];
    for (const t of topics) {
      const all = t.values[field] ?? [];
      const values = all.filter((v): v is number => v !== null);
      missing += all.length - values.length;
      if (values.length === 0) continue;
      const counts = new Map<number, number>();
      for (const v of values) {
        measured++;
        const d = Math.abs(
          stepOf(field, v) - stepOf(field, t.golden[goldenField]),
        );
        if (d === 0) exact++;
        if (d <= 1) withinOne++;
        steps += d;
        counts.set(v, (counts.get(v) ?? 0) + 1);
      }
      stabilities.push(Math.max(...counts.values()) / values.length);
    }
    fields[field] = {
      measured,
      missing,
      exact: measured ? exact / measured : 0,
      withinOne: measured ? withinOne / measured : 0,
      meanSteps: measured ? steps / measured : 0,
      stability: stabilities.length
        ? stabilities.reduce((a, b) => a + b, 0) / stabilities.length
        : 0,
    };
  }
  const signals = {} as Record<SignalField, number>;
  for (const field of SIGNAL_FIELDS) {
    const answers = topics.flatMap((t) =>
      t.signals
        .filter((s): s is Record<SignalField, string> => s !== null)
        .map((s) => s[field] === t.golden.signals[field]),
    );
    signals[field] = answers.length
      ? answers.filter(Boolean).length / answers.length
      : 0;
  }
  return { fields, signals };
}

export async function evaluateRice(
  modules: Module[],
  ruleSet: RuleSet,
  models: AnalysisModels | null,
  runs: number,
  onRun?: (run: number) => void,
  dataset: GoldenDataset = defaultGoldenDataset(),
): Promise<RiceEvalResult> {
  const started = Date.now();
  const topics = new Map<string, TopicRice>();
  let inputTokens = 0;
  let outputTokens = 0;

  for (let run = 0; run < runs; run++) {
    onRun?.(run + 1);
    const sim = await simulateAnalysis(modules, ruleSet, models, dataset);
    inputTokens += sim.inputTokens;
    outputTokens += sim.outputTokens;
    for (const need of dataset.needs) {
      const topic = need.key;
      if (!topics.has(topic)) {
        topics.set(topic, {
          topic,
          label: need.label,
          golden: goldenFor(need),
          values: { impact: [], confidence: [], effort: [], impactLlm: [] },
          signals: [],
        });
      }
      const row = topics.get(topic)!;
      // The evolution about this topic with the most requests.
      const evolution = sim.evolutions
        .filter((e) => sim.topicOf.get(e.id) === topic)
        .sort((a, b) => b.sources.length - a.sources.length)[0];
      row.values.impact.push(evolution?.rice.impact ?? null);
      row.values.confidence.push(evolution?.rice.confidence ?? null);
      row.values.effort.push(evolution?.rice.effort ?? null);
      row.values.impactLlm!.push(evolution?.llmImpact ?? null);
      const s: RiceSignals | undefined = evolution?.signals;
      row.signals.push(
        s
          ? {
              blocking: s.blocking,
              frequency: s.frequency,
              breadth: s.breadth,
              clarity: s.clarity,
            }
          : null,
      );
    }
  }

  const list = [...topics.values()].filter((t) => t.values.impact.length > 0);
  return {
    model: analysisModelsLabel(models) ?? "règles (sans LLM)",
    runs,
    durationMs: Date.now() - started,
    inputTokens,
    outputTokens,
    ...summarize(list),
    topics: list,
  };
}
