import "server-only";
import { instructionsBlock } from "@/app/agent/_lib/rules";
import { getRuleSet } from "@/app/agent/_lib/store";
import { getModules } from "@/app/configuration/_lib/repository";
import { listPendingRequests, markAnalyzed } from "@/app/issues/_lib/store";
import { analysisModelsLabel, resolveAnalysisModels, resolveModel } from "@/lib/llm";
import { alignEvolutions } from "./alignment";
import { ANALYSIS_BATCH_SIZE, analyzeWithLlm } from "./analysis-llm";
import { planAnalysis } from "./analysis-plan";
import { heuristicAnalysis } from "./heuristic-analysis";
import { companyKey, requestSignalsFromLegacy } from "./rice-signals";
import { addSources, createEvolution, createRun, finishRun, getLatestRun, listEvolutions, refreshEvolution, type RunResult } from "./store";

/*
 * Evolutions analysis: groups the feature requests not analyzed yet into
 * evolutions (new or existing), by batches. Triggered by the button or by
 * the cron (twice a day). Two LLM calls per batch (analysis-llm.ts): the
 * grouping, then the RICE signals of the groups found.
 */

const MAX_BATCHES_PER_RUN = 3;
/** A run older than this is considered dead (crashed instance). */
const STALE_RUN_MS = 10 * 60 * 1000;

type FinishedRun = Omit<RunResult, "status"> & { status: "succeeded" | "failed" };

export type AnalysisResult = (FinishedRun & { runId: string; model: string }) | { status: "already_running" };

export async function runEvolutionAnalysis(trigger: "manual" | "cron"): Promise<AnalysisResult> {
  const latest = await getLatestRun();
  if (latest?.status === "running" && Date.now() - new Date(latest.startedAt).getTime() < STALE_RUN_MS) {
    return { status: "already_running" };
  }

  const models = resolveAnalysisModels();
  const model = analysisModelsLabel(models) ?? "rules";
  const ruleSet = await getRuleSet("analysis");
  const instructions = instructionsBlock(ruleSet.instructions);
  const runId = await createRun(trigger, model, ruleSet.version);
  const result: FinishedRun = { status: "succeeded", feedbacksProcessed: 0, evolutionsCreated: 0, evolutionsUpdated: 0, inputTokens: 0, outputTokens: 0, error: null };

  try {
    const { modules } = await getModules();

    for (let batch = 0; batch < MAX_BATCHES_PER_RUN; batch++) {
      const pending = await listPendingRequests(ANALYSIS_BATCH_SIZE);
      if (pending.length === 0) break;

      // Re-read each time: the previous batch may have created evolutions.
      const evolutions = await listEvolutions();
      const existing = evolutions.map((e) => ({ id: e.id, title: e.title, summary: e.summary, kind: e.kind }));

      let answer;
      if (models) {
        // The RICE call re-reads what earlier requests said about the evolutions they join.
        const existingQuotes = Object.fromEntries(evolutions.map((e) => [e.id, e.sources.map((s) => s.quote)]));
        const llm = await analyzeWithLlm(pending, existing, modules, models, instructions, existingQuotes);
        answer = llm.evolutions;
        result.inputTokens += llm.usage.inputTokens;
        result.outputTokens += llm.usage.outputTokens;
      } else {
        answer = heuristicAnalysis(pending, existing, modules);
      }

      const plan = planAnalysis(answer, {
        pendingIds: pending.map((f) => f.id),
        existingIds: existing.map((e) => e.id),
        modules,
        bodies: Object.fromEntries(pending.map((f) => [f.id, f.body])),
        companyOf: Object.fromEntries(pending.map((f) => [f.id, companyKey({ authorEmail: f.authorEmail, authorName: f.authorName, feedbackId: f.id })])),
        existingCompanies: Object.fromEntries(evolutions.map((e) => [e.id, e.sources.map(companyKey)])),
        existingClarities: Object.fromEntries(evolutions.map((e) => [e.id, e.sources.map((s) => s.clarity)])),
        // Requests linked before the per-request signals: their evolution's signals stand for them.
        existingRequestSignals: Object.fromEntries(
          evolutions.map((e) => {
            const own = e.aiSignals ?? e.signals;
            return [e.id, e.sources.map((s) => s.signals ?? (own ? requestSignalsFromLegacy(own) : null))];
          }),
        ),
      });

      for (const create of plan.creates) {
        const id = await createEvolution(create.evolution, runId);
        await addSources(id, create.sources, runId);
        result.evolutionsCreated++;
      }
      for (const update of plan.updates) {
        await refreshEvolution(update.id, update.proposal, runId);
        if ((await addSources(update.id, update.sources, runId)) > 0) result.evolutionsUpdated++;
      }

      await markAnalyzed(pending.map((f) => f.id));
      result.feedbacksProcessed += pending.length;
    }

    // Then the strategic alignment of new evolutions (and of all of them if the strategy changed).
    try {
      const alignment = await alignEvolutions(resolveModel());
      result.inputTokens += alignment.inputTokens;
      result.outputTokens += alignment.outputTokens;
      if (alignment.judged) console.log(`[evolutions analysis] alignement : ${alignment.judged} évolutions évaluées`);
    } catch (error) {
      // Not worth failing the analysis: it will be retried at the next one.
      console.error("[evolutions alignment]", error);
    }
  } catch (error) {
    console.error("[evolutions analysis]", error);
    result.status = "failed";
    result.error = "L'analyse a échoué. Les demandes non traitées le seront à la prochaine analyse.";
  }

  await finishRun(runId, result);
  console.log(
    `[evolutions analysis] ${result.status} · ${model} · ${result.feedbacksProcessed} demandes · ${result.evolutionsCreated} créées, ${result.evolutionsUpdated} complétées · tokens ${result.inputTokens}+${result.outputTokens}`,
  );
  return { ...result, runId, model };
}
