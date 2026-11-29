import "server-only";
import type { TriageSettings } from "@/app/agent/_lib/types";
import { getTriageSettings } from "@/app/agent/_lib/store";
import { postToSlack, isSlackConfigured } from "@/lib/slack";
import type { Module } from "@/app/configuration/_lib/types";
import { buildBugAlert } from "./bug-alert-message";
import { countCompanies } from "@/app/evolutions/_lib/rice-signals";
import { claimTopicAlert, listBugTopicsToAlert, releaseTopicAlert } from "@/app/topics/_lib/store";
import { claimAlert, groupAlert, listPendingAlerts, releaseAlert } from "./store";
import type { Feedback } from "./types";

/** Don't alert on old bugs, e.g. when Slack gets configured after the fact. And one alert per bug topic per day. */
const ALERT_WINDOW_MS = 24 * 60 * 60 * 1000;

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

/**
 * One #dev alert per bug topic: the critical reports grouped into a topic
 * (5 minutes after they arrive, topics/_lib/grouping.ts) make one message
 * with their count. Later reports of a topic alerted in the last 24 hours are
 * grouped with that alert, in the app.
 */
export async function notifyCriticalBugs(modules: Module[], settings: TriageSettings): Promise<AlertStats> {
  const stats: AlertStats = { sent: 0, grouped: 0, failed: 0, skipped: 0 };
  const since = new Date(Date.now() - ALERT_WINDOW_MS).toISOString();
  const pending = await listPendingAlerts(since);
  if (pending.length === 0) return stats;
  if (!isSlackConfigured()) return { ...stats, skipped: pending.length };

  for (const topic of await listBugTopicsToAlert(since, pending)) {
    const reports = [...topic.pending].sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
    const first = reports[0]!;

    if (!(await claimTopicAlert(topic.topicId, since))) {
      // Alerted less than a day ago: these reports join that alert.
      const anchor = topic.reports.find((r) => r.alertedAt)?.id;
      if (!anchor) continue;
      for (const f of reports) {
        await groupAlert(f.id, anchor);
        stats.grouped++;
      }
      continue;
    }
    if (!(await claimAlert(first.id))) {
      await releaseTopicAlert(topic.topicId, topic.alertedAt);
      continue;
    }
    const result = await postToSlack(
      buildBugAlert(first, {
        ...contextFor(first, modules, settings),
        topic: { title: topic.title, reports: topic.reports.length, companies: countCompanies(topic.reports.map((r) => ({ ...r, feedbackId: r.id }))) },
      }),
    );
    if (result.ok) {
      stats.sent++;
      for (const f of reports.slice(1)) {
        await groupAlert(f.id, first.id);
        stats.grouped++;
      }
    } else {
      console.error("[bug alert] Slack refused the message", result.error);
      await releaseAlert(first.id);
      await releaseTopicAlert(topic.topicId, topic.alertedAt);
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
    isUsageQuestion: false,
    isOpinion: false,
    churnRisk: false,
    churnSignal: null,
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
