import "server-only";
import { instructionsBlock } from "@/app/agent/_lib/rules";
import { getRuleSet } from "@/app/agent/_lib/store";
import { getModules } from "@/app/configuration/_lib/repository";
import { analysisModelsLabel, resolveAnalysisModels } from "@/lib/llm";
import { estimateRiceWithLlm, mergeGroups } from "./analysis-llm";
import type { EvolutionProposal } from "./analysis-plan";
import { effortFromSize } from "./rice";
import { clarityOf, combineRequestSignals, confidenceFromSignals, countCompanies, impactFromSignals, legacySignals, type RiceSignals } from "./rice-signals";
import { IMPACT_OF_LEVEL } from "./analysis-schema";
import { createRun, finishRun, listEvolutions, refreshEvolution, setSourceSignals } from "./store";

/*
 * After a split or a merge by the product owner: the RICE of the evolutions
 * concerned, computed again by the LLM (the RICE call only, one call for all
 * of them: the grouping is the PO's now). Logged as an analysis run
 * (trigger po_regroup) and in the Coûts tab like any RICE call.
 */

export type RecomputeResult = { status: "recomputed"; model: string } | { status: "no_llm" } | { status: "failed"; error: string };

export async function recomputeRice(ids: string[]): Promise<RecomputeResult> {
  const models = resolveAnalysisModels();
  // Without an LLM, impact and confidence already follow the requests moved (their own signals, on read).
  if (!models) return { status: "no_llm" };

  const evolutions = (await listEvolutions()).filter((e) => ids.includes(e.id) && e.sources.length > 0);
  if (evolutions.length === 0) return { status: "failed", error: "Évolutions introuvables." };

  const ruleSet = await getRuleSet("analysis");
  const model = analysisModelsLabel(models) ?? models.rice.label;
  const runId = await createRun("po_regroup", model, ruleSet.version);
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
    const rice = await estimateRiceWithLlm(groups, feedbacks, modules, models.rice, instructionsBlock(ruleSet.instructions));
    usage = rice.usage;
    const answers = mergeGroups(groups, rice.estimates);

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
    }
    await finishRun(runId, { status: "succeeded", feedbacksProcessed: 0, evolutionsCreated: 0, evolutionsUpdated: evolutions.length, ...usage, error: null });
    return { status: "recomputed", model };
  } catch (error) {
    console.error("[evolutions regroup] RICE not recomputed", error);
    const message = "Le RICE n'a pas pu être recalculé : les valeurs copiées sont gardées.";
    await finishRun(runId, { status: "failed", feedbacksProcessed: 0, evolutionsCreated: 0, evolutionsUpdated: 0, ...usage, error: message });
    return { status: "failed", error: message };
  }
}
