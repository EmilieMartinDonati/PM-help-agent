import "server-only";
import type { TriageSettings } from "@/app/agent/_lib/types";
import { getTriageSettings } from "@/app/agent/_lib/store";
import { postToSlack, isSlackConfigured } from "@/lib/slack";
import type { Module } from "@/app/configuration/_lib/types";
import { buildBugAlert } from "./bug-alert-message";
import { claimAlert, findRecentAlert, groupAlert, listPendingAlerts, releaseAlert } from "./store";
import type { Feedback } from "./types";

/** One alert per module per hour: later reports are grouped with the first one. */
const GROUPING_WINDOW_MS = 60 * 60 * 1000;
/** Don't alert on old bugs, e.g. when Slack gets configured after the fact. */
const MAX_ALERT_AGE_MS = 24 * 60 * 60 * 1000;

export interface AlertStats {
  sent: number;
  grouped: number;
  failed: number;
  /** Slack not configured: critical bugs wait until it is. */
  skipped: number;
}

function contextFor(feedback: Feedback, modules: Module[], settings: TriageSettings) {
  const target = modules.find((m) => m.id === feedback.moduleId) ?? null;
  const feature = target?.features.find((f) => f.id === feedback.featureId) ?? null;
  const reason = feedback.isBlocking
    ? ("blocking" as const)
    : target && settings.alwaysCriticalModuleIds.includes(target.id)
      ? ("module_rule" as const)
      : ("criticity" as const);
  return {
    moduleName: target?.name ?? null,
    feature: feature ? { name: feature.name, criticity: feature.criticity } : null,
    reason,
    threshold: settings.criticalThreshold,
    appUrl: process.env.APP_URL ?? null,
  };
}

export async function notifyCriticalBugs(modules: Module[], settings: TriageSettings): Promise<AlertStats> {
  const stats: AlertStats = { sent: 0, grouped: 0, failed: 0, skipped: 0 };
  const pending = await listPendingAlerts(new Date(Date.now() - MAX_ALERT_AGE_MS).toISOString());
  if (!isSlackConfigured()) return { ...stats, skipped: pending.length };

  for (const feedback of pending) {
    if (feedback.moduleId) {
      const since = new Date(Date.now() - GROUPING_WINDOW_MS).toISOString();
      const previous = await findRecentAlert(feedback.moduleId, since);
      if (previous && previous !== feedback.id) {
        await groupAlert(feedback.id, previous);
        stats.grouped++;
        continue;
      }
    }

    if (!(await claimAlert(feedback.id))) continue;
    const result = await postToSlack(buildBugAlert(feedback, contextFor(feedback, modules, settings)));
    if (result.ok) {
      stats.sent++;
    } else {
      console.error("[bug alert] Slack refused the message", result.error);
      await releaseAlert(feedback.id);
      stats.failed++;
    }
  }
  return stats;
}

/** A sample critical-bug alert, to check the Slack setup. */
export async function sendTestAlert(): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isSlackConfigured()) return { ok: false, error: "SLACK_DEV_WEBHOOK_URL n'est pas renseignée dans .env.local." };
  const sample: Feedback = {
    id: "test",
    source: "trustpilot",
    externalId: "test",
    authorName: "Julien M.",
    authorEmail: null,
    subject: "Page blanche depuis la mise à jour",
    body: "Depuis hier soir, quand j'ouvre un de nos projets, j'ai une page blanche. Impossible de travailler, toute l'équipe est bloquée.",
    rating: 1,
    receivedAt: new Date().toISOString(),
    sourceUrl: null,
    triagedAt: new Date().toISOString(),
    isBug: true,
    isFeatureRequest: false,
    moduleId: null,
    featureId: null,
    isBlocking: true,
    isCritical: true,
    bugStatus: "new",
    bugSummary: "Page blanche à l'ouverture d'un projet",
    alertedAt: null,
    alertGroupedWith: null,
    triageRulesVersion: null,
    analyzed: false,
  };
  const settings = await getTriageSettings();
  const result = await postToSlack(
    buildBugAlert(sample, {
      moduleName: "Projets",
      feature: null,
      reason: "blocking",
      threshold: settings.criticalThreshold,
      appUrl: process.env.APP_URL ?? null,
      test: true,
    }),
  );
  return result.ok ? result : { ok: false, error: `Slack a refusé le message : ${result.error}` };
}
