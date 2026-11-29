import { createHash } from "node:crypto";
import { z } from "zod";
import type { Module } from "@/app/configuration/_lib/types";
import {
  effortSystemPrompt,
  groupingOutputSchema,
  groupingSystemPrompt,
  riceSystemPrompt,
} from "@/app/evolutions/_lib/analysis-llm";
import {
  effortOutputSchema,
  riceOutputSchema,
  type AnalysisEvolution,
} from "@/app/evolutions/_lib/analysis-schema";
import { RULES_VERSION } from "@/app/evolutions/_lib/rice-signals";
import { analysisModelsLabel, type AnalysisModels } from "@/lib/llm";
import {
  scoreGrouping,
  simulateAnalysis,
  type Simulation,
} from "./analysis-eval";
import { defaultGoldenDataset, type GoldenDataset } from "../golden/golden";
import { goldenFor } from "./rice-eval";
import { instructionsBlock } from "../../../agent/_lib/rules";
import type { RuleSet } from "../../../agent/_lib/types";
import {
  METRICS,
  RICE_SCORING,
  riceErrors,
  type Fingerprint,
  type Metric,
  type MetricSummary,
  type NeedResult,
  type VersionEvalResult,
} from "./version-eval-shared";

/*
 * Versioned evaluation of the whole analysis (grouping + RICE) against the
 * reference dataset, on the same LLM calls:
 * - fingerprintOf: what the result depends on (models, prompts, schemas,
 *   computation rules, reference). A new fingerprint = a new version;
 * - evaluateVersion: N runs, error rates per metric (0 = perfect), and the
 *   raw answers of the model, kept so that a change of the computation alone
 *   can be replayed without calling it again (replay).
 * Not server-only: `npm run eval` uses it.
 */

export const hash = (text: string) =>
  createHash("sha256").update(text).digest("hex").slice(0, 12);

export function fingerprintOf(
  models: AnalysisModels | null,
  ruleSet: RuleSet,
  dataset: GoldenDataset,
  modules: Module[],
): Fingerprint {
  const instructions = instructionsBlock(ruleSet.instructions);
  const rules = "règles (sans LLM)";
  return {
    groupingModel: models?.grouping.label ?? rules,
    riceModel: models?.rice.label ?? rules,
    effortModel: models?.effort.label ?? rules,
    groupingPrompt: hash(groupingSystemPrompt(instructions)),
    ricePrompt: hash(riceSystemPrompt(instructions)),
    groupingSchema: hash(JSON.stringify(z.toJSONSchema(groupingOutputSchema))),
    riceSchema: hash(JSON.stringify(z.toJSONSchema(riceOutputSchema))),
    effortPrompt: hash(effortSystemPrompt(instructions)),
    effortSchema: hash(JSON.stringify(z.toJSONSchema(effortOutputSchema))),
    rulesVersion: RULES_VERSION,
    // What the model sees of the catalog (criticity is not sent to it).
    catalog: hash(
      JSON.stringify(
        modules.map((m) => ({
          id: m.id,
          name: m.name,
          features: m.features.map((f) => ({
            id: f.id,
            name: f.name,
            description: f.description,
          })),
        })),
      ),
    ),
    // The order on screen (position) changes nothing to the result.
    goldenNeeds: hash(
      JSON.stringify(
        dataset.needs.map(({ position, ...need }) => (void position, need)),
      ),
    ),
    goldenFeedbacks: hash(
      JSON.stringify(
        dataset.feedbacks.map((f) => ({
          id: f.id,
          source: f.source,
          author: f.authorEmail ?? f.authorName,
          subject: f.subject,
          body: f.body,
          requests: f.requests,
        })),
      ),
    ),
  };
}

export const versionKeyOf = (fingerprint: Fingerprint) =>
  hash(JSON.stringify(fingerprint));

/** One run against the reference: an error rate per metric, and each need's values. */
type NeedRun = NeedResult["runs"][number] & {
  key: string;
  expected: number;
  golden: NeedResult["golden"];
};

export function scoreRun(
  sim: Simulation,
  modules: Module[],
  dataset: GoldenDataset,
): { metrics: Record<Metric, number>; needs: NeedRun[]; mistakes: string[] } {
  const grouping = scoreGrouping(sim, modules, dataset);
  const wrongLinks = grouping.links - grouping.correctLinks;
  const missed = grouping.expectedPairs - grouping.foundPairs;
  const groupingError =
    grouping.expectedPairs + wrongLinks > 0
      ? (wrongLinks + missed) / (grouping.expectedPairs + wrongLinks)
      : 0;

  const needs = dataset.needs
    .map((need) => {
      const asking = sim.all.filter((i) => i.expected.includes(need.key));
      if (asking.length === 0) return null;
      const evolutions = sim.evolutions.filter(
        (e) => sim.topicOf.get(e.id) === need.key,
      );
      // The evolution about this need with the most requests.
      const main = [...evolutions].sort(
        (a, b) => b.sources.length - a.sources.length,
      )[0];
      const s = main?.signals;
      return {
        key: need.key,
        expected: asking.length,
        requests: main ? main.sources.length : null,
        evolutions: evolutions.length,
        impact: main?.rice.impact ?? null,
        confidence: main?.rice.confidence ?? null,
        effort: main?.rice.effort ?? null,
        signals: s
          ? {
              blocking: s.blocking,
              frequency: s.frequency,
              breadth: s.breadth,
              clarity: s.clarity,
            }
          : null,
        golden: goldenFor(need),
      };
    })
    .filter((n): n is NonNullable<typeof n> => n !== null);

  const metrics: Record<Metric, number> = {
    grouping: groupingError,
    reach: needs.length
      ? needs.reduce(
          (sum, n) =>
            sum +
            (n.requests === null
              ? 1
              : Math.min(1, Math.abs(n.requests - n.expected) / n.expected)),
          0,
        ) / needs.length
      : 0,
    // Same rule as for stored results (version-eval-shared.ts): one notch = ½, needs not found left out.
    ...riceErrors(
      needs.map((n) => ({
        key: n.key,
        label: n.key,
        expectedRequests: n.expected,
        golden: n.golden,
        runs: [n],
      })),
      0,
    ),
  };
  return { metrics, needs, mistakes: grouping.mistakes };
}

function summarize(values: number[]): MetricSummary {
  return {
    mean: values.reduce((a, b) => a + b, 0) / values.length,
    min: Math.min(...values),
    max: Math.max(...values),
  };
}

export interface VersionEvalOutput {
  model: string;
  result: VersionEvalResult;
  /** The model's answers, run by run then batch by batch: what a replay reuses. */
  answers: AnalysisEvolution[][][];
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
}

/**
 * N runs of the analysis on the reference. With `replay` (answers of an
 * earlier evaluation), no model is called: only the computation runs again.
 */
export async function evaluateVersion(options: {
  modules: Module[];
  ruleSet: RuleSet;
  models: AnalysisModels | null;
  dataset?: GoldenDataset;
  runs: number;
  replay?: AnalysisEvolution[][][];
  onRun?: (run: number, of: number) => void;
}): Promise<VersionEvalOutput> {
  const {
    modules,
    ruleSet,
    models,
    dataset = defaultGoldenDataset(),
  } = options;
  const runs = options.replay ? options.replay.length : options.runs;
  const started = Date.now();
  const perRun: Record<Metric, number>[] = [];
  const answers: AnalysisEvolution[][][] = [];
  const needs = new Map<string, NeedResult>();
  let mistakes: string[] = [];
  let inputTokens = 0;
  let outputTokens = 0;

  for (let run = 0; run < runs; run++) {
    options.onRun?.(run + 1, runs);
    const sim = await simulateAnalysis(
      modules,
      ruleSet,
      models,
      dataset,
      options.replay?.[run],
    );
    inputTokens += sim.inputTokens;
    outputTokens += sim.outputTokens;
    answers.push(sim.answers);
    const scored = scoreRun(sim, modules, dataset);
    perRun.push(scored.metrics);
    if (run === 0) mistakes = scored.mistakes;
    for (const { key, expected, golden, ...values } of scored.needs) {
      const need = needs.get(key) ?? {
        key,
        label: dataset.needs.find((n) => n.key === key)?.label ?? key,
        expectedRequests: expected,
        golden,
        runs: [],
      };
      need.runs.push(values);
      needs.set(key, need);
    }
  }

  return {
    model: options.replay
      ? "rejeu (sans LLM)"
      : (analysisModelsLabel(models) ?? "règles (sans LLM)"),
    result: {
      riceScoring: RICE_SCORING,
      perRun,
      summary: Object.fromEntries(
        METRICS.map((m) => [m, summarize(perRun.map((r) => r[m]))]),
      ) as Record<Metric, MetricSummary>,
      needs: [...needs.values()],
      mistakes,
    },
    answers,
    inputTokens,
    outputTokens,
    durationMs: Date.now() - started,
  };
}
