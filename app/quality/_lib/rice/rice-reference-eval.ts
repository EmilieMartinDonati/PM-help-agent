import type { Module } from "@/app/configuration/_lib/types";
import { estimateRiceWithLlm, mergeGroups } from "@/app/evolutions/_lib/analysis-llm";
import { IMPACT_OF_LEVEL } from "@/app/evolutions/_lib/analysis-schema";
import { clarityOf, combineRequestSignals, confidenceFromSignals, impactFromSignals, legacySignals, type RiceSignals } from "@/app/evolutions/_lib/rice-signals";
import { RULES_VERSION } from "@/app/evolutions/_lib/rice-signals";
import type { ResolvedModel } from "@/lib/llm";
import { instructionsBlock } from "../../../agent/_lib/rules";
import type { RuleSet } from "../../../agent/_lib/types";
import { goldenFor, summarize, type FieldSummary, type SignalField, type TopicRice } from "../analysis/rice-eval";
import { defaultGoldenDataset, type GoldenDataset } from "../golden/golden";
import { batches, referenceGroups } from "./reference-groups";

/*
 * The RICE call alone, on the reference groups (each need with exactly the
 * requests annotated for it): the signals of each request, then impact and
 * confidence computed by the code as in "Estimer" (regroup.ts), against the
 * expected values. The effort is not asked here (its own evaluation).
 * Used by `npm run eval:rice`. Not server-only so the script can import it.
 */

export const RICE_REFERENCE_FIELDS = ["impact", "confidence", "impactLlm"] as const;

export interface RiceReferenceResult {
  model: string;
  rulesVersion: number;
  runs: number;
  needs: number;
  fields: Record<(typeof RICE_REFERENCE_FIELDS)[number], FieldSummary>;
  /** Share of the model's signals equal to the expected ones (the combination of its answers per request). */
  signals: Record<SignalField, number>;
  /** Needs × runs the model skipped (neutral values). */
  missing: number;
  topics: TopicRice[];
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
}

export async function evaluateRiceOnReference(
  modules: Module[],
  ruleSet: RuleSet,
  resolved: ResolvedModel,
  runs = 3,
  dataset: GoldenDataset = defaultGoldenDataset(),
  onRun?: (run: number) => void,
): Promise<RiceReferenceResult> {
  const started = Date.now();
  const { groups, feedbacks } = referenceGroups(dataset, modules);
  const instructions = instructionsBlock(ruleSet.instructions);
  const topics = new Map<string, TopicRice>(
    groups.map(({ need }) => [need.key, { topic: need.key, label: need.label, golden: goldenFor(need), values: { impact: [], confidence: [], effort: [], impactLlm: [] }, signals: [] }]),
  );
  let inputTokens = 0;
  let outputTokens = 0;
  let missing = 0;

  for (let run = 0; run < runs; run++) {
    onRun?.(run + 1);
    for (const batch of batches(groups)) {
      const rice = await estimateRiceWithLlm(batch.map((b) => b.group), feedbacks, modules, resolved, instructions);
      inputTokens += rice.usage.inputTokens;
      outputTokens += rice.usage.outputTokens;
      const answers = mergeGroups(batch.map((b) => b.group), rice.estimates);
      for (const [i, { need, companies }] of batch.entries()) {
        const row = topics.get(need.key)!;
        if (!rice.estimates.has(`g${i + 1}`)) {
          missing++;
          row.values.impact.push(null);
          row.values.confidence.push(null);
          row.values.impactLlm!.push(null);
          row.signals.push(null);
          continue;
        }
        const answer = answers[i]!;
        // The same computation as "Estimer" (regroup.ts).
        const details = combineRequestSignals(answer.sources.map((s) => s.signals ?? null));
        const signals: RiceSignals = { ...legacySignals(details), details, clarity: clarityOf(answer.sources.map((s) => s.clarity ?? null)), agreement: answer.agreement };
        row.values.impact.push(impactFromSignals(signals));
        row.values.confidence.push(confidenceFromSignals(signals, companies));
        row.values.impactLlm!.push(IMPACT_OF_LEVEL[answer.overallImpact] ?? null);
        row.signals.push({ blocking: signals.blocking, frequency: signals.frequency, breadth: signals.breadth, clarity: signals.clarity });
      }
    }
  }

  const list = [...topics.values()];
  const { fields, signals } = summarize(list, RICE_REFERENCE_FIELDS);
  return {
    model: resolved.label,
    rulesVersion: RULES_VERSION,
    runs,
    needs: list.length,
    fields: { impact: fields.impact, confidence: fields.confidence, impactLlm: fields.impactLlm! },
    signals,
    missing,
    topics: list,
    inputTokens,
    outputTokens,
    durationMs: Date.now() - started,
  };
}
