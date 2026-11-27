import "server-only";
import { instructionsBlock } from "@/app/agent/_lib/rules";
import { getRuleSet } from "@/app/agent/_lib/store";
import { getModules } from "@/app/configuration/_lib/repository";
import { resolveModel } from "@/lib/llm";
import { notifyCriticalBugs, type AlertStats } from "./bug-alerts";
import { heuristicTriage } from "./heuristic-triage";
import { TRIAGE_BATCH_SIZE, triageWithLlm, type TriageUsage } from "./triage-llm";
import { decideTriage } from "./triage-rules";
import type { TriageResult } from "./triage-schema";
import { listUntriaged, saveTriage } from "./store";

/*
 * Triage of new feedbacks, in batches: bug and/or feature request, affected
 * module and feature, blocking or not. The critical decision is taken in code
 * (triage-rules.ts), then critical bugs are alerted in the dev channel.
 *
 * Runs right after a webhook or a simulation, and every minute from the
 * Issues page (catch-up if a run failed).
 */

/** Batches per run: 3 × 20 feedbacks. The rest waits for the next run. */
const MAX_BATCHES_PER_RUN = 3;

export interface TriageStats {
  mode: "llm" | "heuristic";
  model: string | null;
  rulesVersion: string;
  triaged: number;
  bugs: number;
  critical: number;
  featureRequests: number;
  usage: TriageUsage;
  alerts: AlertStats;
  error?: string;
}

// One run at a time per server instance; saveTriage/claimAlert guard the rest.
let running: Promise<TriageStats> | null = null;

export function triagePending(): Promise<TriageStats> {
  running ??= runTriage().finally(() => {
    running = null;
  });
  return running;
}

async function runTriage(): Promise<TriageStats> {
  const resolved = resolveModel();
  const [{ modules }, ruleSet] = await Promise.all([getModules(), getRuleSet("triage")]);
  const settings = ruleSet.settings!;
  const instructions = instructionsBlock(ruleSet.instructions);
  const stats: TriageStats = {
    mode: resolved ? "llm" : "heuristic",
    model: resolved?.label ?? null,
    rulesVersion: ruleSet.version,
    triaged: 0,
    bugs: 0,
    critical: 0,
    featureRequests: 0,
    usage: { inputTokens: 0, outputTokens: 0 },
    alerts: { sent: 0, grouped: 0, failed: 0, skipped: 0 },
  };

  try {
    for (let batch = 0; batch < MAX_BATCHES_PER_RUN; batch++) {
      const pending = await listUntriaged(TRIAGE_BATCH_SIZE);
      if (pending.length === 0) break;

      let results: TriageResult[];
      if (resolved) {
        const answer = await triageWithLlm(pending, modules, resolved, instructions);
        results = answer.results;
        stats.usage.inputTokens += answer.usage.inputTokens;
        stats.usage.outputTokens += answer.usage.outputTokens;
      } else {
        results = pending.map((f) => heuristicTriage(f, modules));
      }

      const byId = new Map(pending.map((f) => [f.id, f]));
      for (const result of results) {
        const feedback = byId.get(result.feedbackId);
        const decision = decideTriage(result, modules, {
          threshold: settings.criticalThreshold,
          alwaysCriticalModuleIds: settings.alwaysCriticalModuleIds,
          blockingKeywords: settings.blockingKeywords,
          text: `${feedback?.subject ?? ""}\n${feedback?.body ?? ""}`,
        });
        if (!(await saveTriage({ ...decision, rulesVersion: ruleSet.version }))) continue;
        stats.triaged++;
        if (decision.isBug) stats.bugs++;
        if (decision.isCritical) stats.critical++;
        if (decision.isFeatureRequest) stats.featureRequests++;
      }
      // The model skipped some feedbacks: stop here, the next run retries them.
      if (results.length < pending.length) break;
    }
  } catch (error) {
    console.error("[triage]", error);
    stats.error = "Le tri a échoué ; nouvel essai à la prochaine minute.";
  }

  try {
    stats.alerts = await notifyCriticalBugs(modules, settings);
  } catch (error) {
    console.error("[bug alerts]", error);
  }

  if (stats.triaged > 0) {
    console.log(
      `[triage] ${stats.triaged} triés (${stats.mode}${stats.model ? ` ${stats.model}` : ""}) · ${stats.bugs} bugs dont ${stats.critical} critiques · ${stats.featureRequests} demandes · tokens ${stats.usage.inputTokens}+${stats.usage.outputTokens} · alertes ${stats.alerts.sent} envoyées, ${stats.alerts.grouped} regroupées`,
    );
  }
  return stats;
}
