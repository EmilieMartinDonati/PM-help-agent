import type { Module } from "@/app/configuration/_lib/types";
import { estimateEffortWithLlm } from "@/app/evolutions/_lib/analysis-llm";
import type { ResolvedModel } from "@/lib/llm";
import { instructionsBlock } from "../../../agent/_lib/rules";
import type { RuleSet } from "../../../agent/_lib/types";
import { defaultGoldenDataset, EFFORT_SIZES, type EffortSize, type GoldenDataset } from "../golden/golden";
import { batches, referenceGroups } from "../rice/reference-groups";

/*
 * The effort call alone, on the reference groups (each need with exactly the
 * requests annotated for it), against the expected size of each need: exact,
 * one size away, mean gap in sizes, direction (over or under), stability
 * between runs. Used by `npm run eval:effort`. Not server-only so the script
 * can import it.
 */

export interface EffortNeedResult {
  key: string;
  label: string;
  expected: EffortSize;
  /** One per run; null = the model skipped this need. */
  sizes: (EffortSize | null)[];
  /** The model's reasoning in the first run. */
  reasoning: string | null;
}

export interface EffortEvalResult {
  model: string;
  runs: number;
  needs: number;
  /** Over all needs × runs answered. */
  exact: number;
  withinOne: number;
  /** Mean gap, in sizes (XS → S = 1). */
  meanSteps: number;
  /** Mean signed gap: above 0 = the model overestimates. */
  bias: number;
  over: number;
  under: number;
  /** Mean share of runs giving the most frequent size of each need. */
  stability: number;
  missing: number;
  rows: EffortNeedResult[];
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
}

const step = (size: EffortSize) => EFFORT_SIZES.indexOf(size);

export async function evaluateEffort(
  modules: Module[],
  ruleSet: RuleSet,
  resolved: ResolvedModel,
  runs = 3,
  dataset: GoldenDataset = defaultGoldenDataset(),
  onRun?: (run: number) => void,
): Promise<EffortEvalResult> {
  const started = Date.now();
  const { groups } = referenceGroups(dataset, modules);
  const instructions = instructionsBlock(ruleSet.instructions);
  const rows = new Map<string, EffortNeedResult>(
    groups.map(({ need }) => [need.key, { key: need.key, label: need.label, expected: need.effortSize, sizes: [], reasoning: null }]),
  );
  let inputTokens = 0;
  let outputTokens = 0;

  for (let run = 0; run < runs; run++) {
    onRun?.(run + 1);
    for (const batch of batches(groups)) {
      const effort = await estimateEffortWithLlm(batch.map((b) => b.group), modules, resolved, instructions);
      inputTokens += effort.usage.inputTokens;
      outputTokens += effort.usage.outputTokens;
      for (const [i, { need }] of batch.entries()) {
        const answer = effort.estimates.get(`g${i + 1}`);
        const row = rows.get(need.key)!;
        row.sizes.push(answer?.effortSize ?? null);
        if (run === 0) row.reasoning = answer?.reasoning.trim() || null;
      }
    }
  }

  const list = [...rows.values()];
  return { model: resolved.label, runs, ...scoreEffort(list), rows: list, inputTokens, outputTokens, durationMs: Date.now() - started };
}

/** The measures over the needs' sizes. Pure. */
export function scoreEffort(rows: EffortNeedResult[]): Omit<EffortEvalResult, "model" | "runs" | "rows" | "inputTokens" | "outputTokens" | "durationMs"> {
  let answered = 0, exact = 0, withinOne = 0, steps = 0, signed = 0, over = 0, under = 0, missing = 0;
  const stabilities: number[] = [];
  for (const row of rows) {
    const counts = new Map<EffortSize, number>();
    for (const size of row.sizes) {
      if (size === null) {
        missing++;
        continue;
      }
      answered++;
      const gap = step(size) - step(row.expected);
      if (gap === 0) exact++;
      if (Math.abs(gap) <= 1) withinOne++;
      if (gap > 0) over++;
      if (gap < 0) under++;
      steps += Math.abs(gap);
      signed += gap;
      counts.set(size, (counts.get(size) ?? 0) + 1);
    }
    const given = row.sizes.length - row.sizes.filter((s) => s === null).length;
    if (given > 0) stabilities.push(Math.max(...counts.values()) / given);
  }
  const share = (n: number) => (answered ? n / answered : 0);
  return {
    needs: rows.length,
    exact: share(exact),
    withinOne: share(withinOne),
    meanSteps: share(steps),
    bias: share(signed),
    over,
    under,
    stability: stabilities.length ? stabilities.reduce((a, b) => a + b, 0) / stabilities.length : 0,
    missing,
  };
}
