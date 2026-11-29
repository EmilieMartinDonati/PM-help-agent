import "server-only";
import { instructionsBlock } from "@/app/agent/_lib/rules";
import { getRuleSet } from "@/app/agent/_lib/store";
import { getModules } from "@/app/configuration/_lib/repository";
import { listPendingRequests, markAnalyzed } from "@/app/issues/_lib/store";
import { resolveGroupingModel } from "@/lib/llm";
import { ANALYSIS_BATCH_SIZE, groupRequestsWithLlm } from "./analysis-llm";
import { planAnalysis } from "./analysis-plan";
import { heuristicAnalysis } from "./heuristic-analysis";
import { companyKey, requestSignalsFromLegacy } from "./rice-signals";
import { addSources, createEvolution, createRun, finishRun, getLatestRun, listEvolutions, refreshEvolutionGrouping, type RunResult } from "./store";

/*
 * Evolutions analysis: groups the feature requests not analyzed yet into
 * evolutions (new or existing), by batches. Triggered by the cron (twice a
 * day) or by "Regrouper" in Sujets. The grouping call only: the RICE is
 * estimated when the product owner clicks "Estimer" (regroup.ts), so a new
 * evolution is "Non estimée" and an existing one shows "+N depuis
 * l'estimation".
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

  const grouping = resolveGroupingModel();
  const model = grouping?.label ?? "rules";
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
      if (grouping) {
        const llm = await groupRequestsWithLlm(pending, existing, modules, grouping, instructions);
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
        const { summary, groupingConfidence, groupingDifferences } = update.proposal;
        await refreshEvolutionGrouping(update.id, { summary, groupingConfidence, groupingDifferences }, runId);
        if ((await addSources(update.id, update.sources, runId)) > 0) result.evolutionsUpdated++;
      }

      await markAnalyzed(pending.map((f) => f.id));
      result.feedbacksProcessed += pending.length;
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
