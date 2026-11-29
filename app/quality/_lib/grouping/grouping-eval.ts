import type { Module } from "@/app/configuration/_lib/types";
import type { ResolvedModel } from "@/lib/llm";
import type { RuleSet } from "../../../agent/_lib/types";
import { scoreGrouping, simulateAnalysis, type TopicRow } from "../analysis/analysis-eval";
import { defaultGoldenDataset, type GoldenDataset } from "../golden/golden";

/*
 * The grouping alone, on the feature requests of the reference set (the
 * triage is taken as perfect: only the feedbacks that ask for something are
 * sent). Batches of 20 in arrival order, each one seeing the evolutions made
 * by the previous ones, like production. Only the grouping call is made: no
 * RICE, no effort. Several runs, to see how stable the model is.
 * Used by `npm run eval:grouping`. Not server-only so the script can import it.
 */

export interface GroupingRun {
  /** Requests attached to the wrong need, or forgotten (0 = perfect, 1 = all wrong). */
  error: number;
  /** Links feedback → evolution that are right. */
  precision: number;
  /** Expected (feedback, need) pairs found. */
  recall: number;
  evolutions: number;
  /** Needs spread over more than one evolution. */
  splitNeeds: number;
  /** Evolutions mixing different needs. */
  mixedEvolutions: number;
  /** Evolutions with the right kind (new, improvement, already exists). */
  kind: number;
  /** Improvements attached to the right catalog feature. */
  feature: number;
  unassigned: number;
}

export interface GroupingEvalResult {
  mode: string;
  runs: number;
  needs: number;
  feedbacks: number;
  perRun: GroupingRun[];
  /** Mean of the runs, per measure. */
  mean: GroupingRun;
  /** Per need: requests found in each run, and the evolutions of the first run. */
  rows: (TopicRow & { foundPerRun: number[] })[];
  /** Share of needs found identically in every run. */
  stability: number;
  /** Mistakes of the first run, in words. */
  mistakes: string[];
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
}

const ratio = (n: number, d: number) => (d > 0 ? n / d : 1);

export async function evaluateGrouping(
  modules: Module[],
  ruleSet: RuleSet,
  resolved: ResolvedModel | null,
  runs = 3,
  dataset: GoldenDataset = defaultGoldenDataset(),
  onRun?: (run: number) => void,
): Promise<GroupingEvalResult> {
  const started = Date.now();
  const perRun: GroupingRun[] = [];
  const rowsPerRun: TopicRow[][] = [];
  let mistakes: string[] = [];
  let inputTokens = 0;
  let outputTokens = 0;
  let feedbacks = 0;

  for (let run = 0; run < runs; run++) {
    onRun?.(run + 1);
    const sim = await simulateAnalysis(modules, ruleSet, null, dataset, undefined, resolved);
    const g = scoreGrouping(sim, modules, dataset);
    inputTokens += g.inputTokens;
    outputTokens += g.outputTokens;
    feedbacks = g.feedbacks;
    const wrongLinks = g.links - g.correctLinks;
    const missed = g.expectedPairs - g.foundPairs;
    perRun.push({
      error: g.expectedPairs + wrongLinks > 0 ? (wrongLinks + missed) / (g.expectedPairs + wrongLinks) : 0,
      precision: ratio(g.correctLinks, g.links),
      recall: ratio(g.foundPairs, g.expectedPairs),
      evolutions: g.evolutions,
      splitNeeds: g.splitTopics,
      mixedEvolutions: g.mixedEvolutions,
      kind: ratio(g.correctKind, g.evolutions),
      feature: ratio(g.correctFeature, g.featureExpected),
      unassigned: g.unassigned,
    });
    rowsPerRun.push(g.rows);
    if (run === 0) mistakes = g.mistakes;
  }

  const keys = Object.keys(perRun[0]!) as (keyof GroupingRun)[];
  const mean = Object.fromEntries(keys.map((k) => [k, perRun.reduce((s, r) => s + r[k], 0) / perRun.length])) as unknown as GroupingRun;
  const rows = rowsPerRun[0]!.map((row) => ({
    ...row,
    foundPerRun: rowsPerRun.map((rs) => rs.find((r) => r.topic === row.topic)?.found ?? 0),
  }));
  const stable = rows.filter((r) => r.foundPerRun.every((f) => f === r.foundPerRun[0])).length;

  return {
    mode: resolved?.label ?? "règles (sans LLM)",
    runs,
    needs: rows.length,
    feedbacks,
    perRun,
    mean,
    rows,
    stability: ratio(stable, rows.length),
    mistakes,
    inputTokens,
    outputTokens,
    durationMs: Date.now() - started,
  };
}
