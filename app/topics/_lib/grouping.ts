import "server-only";
import { getModules } from "@/app/configuration/_lib/repository";
import { resolveGroupingModel } from "@/lib/llm";
import { groupTopicsWithLlm, TOPIC_BATCH_SIZE } from "./grouping-llm";
import { planTopicGrouping } from "./grouping-plan";
import { heuristicTopicGrouping } from "./heuristic-grouping";
import { addTopicSources, claimForGrouping, createTopic, listFeedbacksToGroup, listTopicBriefs, refreshTopic, releaseGrouping } from "./store";
import type { GroupedNature } from "./types";

/*
 * Groups bugs, usage questions and opinions into topics (requests go through
 * the evolutions analysis). Bugs: 5 minutes after their triage, so several
 * reports of one outage arrive together and make one alert. Usage questions
 * and opinions: twice a day (cron) or with the "Regrouper" button.
 */

/** A bug waits this long for other reports of the same problem. */
export const BUG_WAIT_MS = 5 * 60 * 1000;
const MAX_BATCHES_PER_RUN = 3;

export interface GroupingStats {
  nature: GroupedNature;
  grouped: number;
  created: number;
  updated: number;
  /** Bugs triaged less than 5 minutes ago: grouped at a later pass. */
  waiting: number;
  inputTokens: number;
  outputTokens: number;
  error?: string;
}

// One run per nature at a time on this instance; the claims guard the rest.
const running = new Map<GroupedNature, Promise<GroupingStats>>();

export function groupNature(nature: GroupedNature, options: { force?: boolean; now?: number } = {}): Promise<GroupingStats> {
  const current = running.get(nature);
  if (current) return current;
  const run = runGrouping(nature, options).finally(() => running.delete(nature));
  running.set(nature, run);
  return run;
}

/** The bugs: only once the oldest waiting one is 5 minutes old (unless forced). */
export const groupPendingBugs = (options: { force?: boolean; now?: number } = {}) => groupNature("bug", options);

/** What the cron and the "Regrouper" button run. */
export async function groupAllNatures(options: { force?: boolean } = {}): Promise<GroupingStats[]> {
  const stats: GroupingStats[] = [];
  for (const nature of ["bug", "usage", "opinion"] as const) stats.push(await groupNature(nature, options));
  return stats;
}

async function runGrouping(nature: GroupedNature, { force = false, now = Date.now() }: { force?: boolean; now?: number }): Promise<GroupingStats> {
  const stats: GroupingStats = { nature, grouped: 0, created: 0, updated: 0, waiting: 0, inputTokens: 0, outputTokens: 0 };
  const resolved = resolveGroupingModel();
  let modules: Awaited<ReturnType<typeof getModules>>["modules"] | null = null;

  for (let batch = 0; batch < MAX_BATCHES_PER_RUN; batch++) {
    const waiting = await listFeedbacksToGroup(nature, TOPIC_BATCH_SIZE);
    if (waiting.length === 0) break;
    if (nature === "bug" && !force) {
      const oldest = Math.min(...waiting.map((f) => new Date(f.triagedAt ?? now).getTime()));
      if (now - oldest < BUG_WAIT_MS) {
        stats.waiting = waiting.length;
        break;
      }
    }

    const claimed = new Set(await claimForGrouping(nature, waiting.map((f) => f.id)));
    const items = waiting.filter((f) => claimed.has(f.id));
    if (items.length === 0) break;

    try {
      modules ??= (await getModules()).modules;
      const existing = await listTopicBriefs(nature);
      let groups;
      if (resolved) {
        const answer = await groupTopicsWithLlm(nature, items, existing, modules, resolved);
        groups = answer.groups;
        stats.inputTokens += answer.usage.inputTokens;
        stats.outputTokens += answer.usage.outputTokens;
      } else {
        groups = heuristicTopicGrouping(nature, items, existing);
      }
      const plan = planTopicGrouping(nature, groups, { batch: items, existingIds: existing.map((t) => t.id), modules });
      for (const create of plan.creates) {
        const id = await createTopic(create.draft);
        await addTopicSources(id, create.sources);
        stats.created++;
      }
      for (const update of plan.updates) {
        await refreshTopic(update.id, update);
        if ((await addTopicSources(update.id, update.sources)) > 0) stats.updated++;
      }
      stats.grouped += items.length;
    } catch (error) {
      console.error(`[topics ${nature}]`, error);
      await releaseGrouping(nature, items.map((f) => f.id)).catch(() => undefined);
      stats.error = "Le regroupement a échoué ; nouvel essai au prochain passage.";
      break;
    }
  }

  if (stats.grouped > 0) {
    console.log(
      `[topics ${nature}] ${stats.grouped} regroupés (${resolved?.label ?? "règles"}) · ${stats.created} sujets créés, ${stats.updated} complétés · tokens ${stats.inputTokens}+${stats.outputTokens}`,
    );
  }
  return stats;
}
