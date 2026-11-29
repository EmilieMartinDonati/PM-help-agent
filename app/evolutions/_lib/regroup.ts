import "server-only";
import { instructionsBlock } from "@/app/agent/_lib/rules";
import { getRuleSet } from "@/app/agent/_lib/store";
import { getModules } from "@/app/configuration/_lib/repository";
import { analysisModelsLabel, resolveAlignmentModel, resolveAnalysisModels } from "@/lib/llm";
import { alignEvolutions } from "./alignment";
import { estimateWithLlm } from "./analysis-llm";
import type { EvolutionProposal } from "./analysis-plan";
import { estimateState } from "./estimation";
import { effortFromSize } from "./rice";
import { clarityOf, combineRequestSignals, confidenceFromSignals, countCompanies, impactFromSignals, legacySignals, type RiceSignals } from "./rice-signals";
import { IMPACT_OF_LEVEL } from "./analysis-schema";
import { createRun, finishRun, listEvolutions, markEstimated, refreshEvolution, setSourceSignals } from "./store";

/*
 * The RICE of some evolutions, estimated by the LLM (the RICE call and the
 * effort call, side by side, by batches): "Estimer" in Évolutions (trigger estimate), and after
 * a split or a merge by the product owner (po_regroup). Logged as an analysis
 * run and in the Coûts tab like any RICE call. The estimate is dated, with the
 * number of requests it was made on (markEstimated).
 */

export type RecomputeResult = { status: "recomputed"; model: string; estimated: number } | { status: "no_llm"; estimated: number } | { status: "failed"; error: string };

/** After a split or a merge. */
export const recomputeRice = (ids: string[]) => estimateEvolutions(ids, "po_regroup");

/** "Estimer" in the banner: the evolutions to study not estimated yet, or worth estimating again. */
export async function estimateWaiting(): Promise<RecomputeResult> {
  const ids = (await listEvolutions())
    .filter((e) => e.status === "to_review" && e.sources.length > 0)
    .filter((e) => {
      const state = estimateState(e);
      return !state.estimated || state.stale;
    })
    .map((e) => e.id);
  if (ids.length === 0) return { status: "recomputed", model: "", estimated: 0 };
  return estimateEvolutions(ids, "estimate");
}

/** Evolutions per RICE call: one call for all of them would be too long for a small model. */
const ESTIMATE_BATCH = 8;

export async function estimateEvolutions(ids: string[], trigger: "estimate" | "po_regroup"): Promise<RecomputeResult> {
  const evolutions = (await listEvolutions()).filter((e) => ids.includes(e.id) && e.sources.length > 0);
  if (evolutions.length === 0) return { status: "failed", error: "Évolutions introuvables." };

  const models = resolveAnalysisModels();
  if (!models) {
    // Without an LLM, impact and confidence follow the requests' own signals (keywords, on read): the estimate is only dated.
    for (const e of evolutions) await markEstimated(e.id, e.sources.length);
    return { status: "no_llm", estimated: evolutions.length };
  }

  const ruleSet = await getRuleSet("analysis");
  const model = analysisModelsLabel(models) ?? models.rice.label;
  let estimated = 0;
  for (let i = 0; i < evolutions.length; i += ESTIMATE_BATCH) {
    const result = await estimateBatch(evolutions.slice(i, i + ESTIMATE_BATCH), trigger, model, models, ruleSet);
    if (result.status === "failed") return estimated ? { status: "failed", error: `${estimated} évolution${estimated > 1 ? "s" : ""} estimée${estimated > 1 ? "s" : ""}, puis : ${result.error}` } : result;
    estimated += result.estimated;
  }
  // Then the strategic alignment of the evolutions never judged yet.
  try {
    await alignEvolutions(resolveAlignmentModel());
  } catch (error) {
    console.error("[evolutions alignment]", error);
  }
  return { status: "recomputed", model, estimated };
}

async function estimateBatch(
  evolutions: Awaited<ReturnType<typeof listEvolutions>>,
  trigger: "estimate" | "po_regroup",
  model: string,
  models: NonNullable<ReturnType<typeof resolveAnalysisModels>>,
  ruleSet: Awaited<ReturnType<typeof getRuleSet>>,
): Promise<RecomputeResult> {
  const runId = await createRun(trigger, model, ruleSet.version);
  let usage = { inputTokens: 0, outputTokens: 0 };

  try {
    const { modules } = await getModules();
    const groups = evolutions.map((e) => ({
      existingEvolutionId: null,
      title: e.title,
      problem: e.problem,
      summary: e.summary,
      kind: e.kind,
      moduleId: e.moduleId,
      featureId: e.featureId,
      confidence: e.groupingConfidence ?? "high",
      differences: e.groupingDifferences,
      // Every request is sent as new: the estimate starts over from the requests now behind it.
      sources: e.sources.map((s) => ({ feedbackId: s.feedbackId, quote: s.quote })),
    }));
    const feedbacks = evolutions.flatMap((e) => e.sources.map((s) => ({ id: s.feedbackId, source: s.source, subject: s.subject, body: s.body })));
    // The RICE signals and the effort: two calls, each on its own model.
    const estimate = await estimateWithLlm(groups, feedbacks, modules, models, instructionsBlock(ruleSet.instructions));
    usage = estimate.usage;
    const answers = estimate.evolutions;

    for (const [i, evolution] of evolutions.entries()) {
      const answer = answers[i]!;
      await setSourceSignals(evolution.id, answer.sources.map((s) => ({ feedbackId: s.feedbackId, clarity: s.clarity ?? null, signals: s.signals ?? null })), runId);
      const details = combineRequestSignals(answer.sources.map((s) => s.signals ?? null));
      const signals: RiceSignals = { ...legacySignals(details), details, clarity: clarityOf(answer.sources.map((s) => s.clarity ?? null)), agreement: answer.agreement };
      const companies = countCompanies(evolution.sources);
      const proposal: EvolutionProposal = {
        rice: { impact: impactFromSignals(signals), confidence: confidenceFromSignals(signals, companies), effort: effortFromSize(answer.effortSize) },
        signals,
        effortSize: answer.effortSize,
        companies,
        llmImpact: IMPACT_OF_LEVEL[answer.overallImpact] ?? 1,
        riceRationale: answer.rationale.trim(),
        summary: null,
        groupingConfidence: evolution.groupingConfidence ?? "high",
        groupingDifferences: evolution.groupingDifferences,
      };
      // The PO's corrections follow the usual rule: kept, cleared, or "à revoir".
      await refreshEvolution(evolution.id, proposal, runId);
      await markEstimated(evolution.id, evolution.sources.length);
    }
    await finishRun(runId, { status: "succeeded", feedbacksProcessed: 0, evolutionsCreated: 0, evolutionsUpdated: evolutions.length, ...usage, error: null });
    return { status: "recomputed", model, estimated: evolutions.length };
  } catch (error) {
    console.error(`[evolutions ${trigger}] RICE not estimated`, error);
    const message = trigger === "po_regroup" ? "Le RICE n'a pas pu être recalculé : les valeurs copiées sont gardées." : "L'estimation a échoué ; réessayez dans un instant.";
    await finishRun(runId, { status: "failed", feedbacksProcessed: 0, evolutionsCreated: 0, evolutionsUpdated: 0, ...usage, error: message });
    return { status: "failed", error: message };
  }
}
