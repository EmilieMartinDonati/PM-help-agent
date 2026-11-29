import "server-only";
import { listEvolutions } from "@/app/evolutions/_lib/store";
import { computeStats } from "@/app/evolutions/_lib/rice";
import { companyKey, countCompanies } from "@/app/evolutions/_lib/rice-signals";
import type { EvolutionStatus, GroupingConfidence } from "@/app/evolutions/_lib/types";
import { memoryFeedbacks } from "@/app/issues/_lib/store";
import type { Feedback } from "@/app/issues/_lib/types";
import { createAdminClient, isAdminConfigured } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/database.types";
import { MAX_EXISTING_TOPICS } from "./grouping-llm";
import type { PlannedSource, TopicDraft } from "./grouping-plan";
import type { GroupedNature, GroupingInput, Tone, Topic, TopicBrief, TopicNature, TopicSource } from "./types";

/*
 * Storage for topics: Supabase when configured, otherwise in memory (demo).
 * Requests are topics too (same id as their evolution), written by the
 * evolutions analysis; here they are only read.
 */

interface StoredTopic {
  id: string;
  nature: GroupedNature;
  title: string;
  problem: string;
  summary: string;
  moduleId: string | null;
  featureId: string | null;
  groupingConfidence: GroupingConfidence | null;
  groupingDifferences: string | null;
  alertedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface MemoryStore {
  topics: StoredTopic[];
  links: { topicId: string; feedbackId: string; quote: string; tone: Tone | null }[];
  /** When each nature of a feedback was grouped (in Supabase: feedbacks.<nature>_grouped_at). */
  grouped: Record<GroupedNature, Record<string, string>>;
}

const globalStore = globalThis as unknown as { __topicStore?: MemoryStore };
function memory(): MemoryStore {
  globalStore.__topicStore ??= { topics: [], links: [], grouped: { bug: {}, usage: {}, opinion: {} } };
  return globalStore.__topicStore;
}

const FLAG = { bug: "is_bug", usage: "is_usage_question", opinion: "is_opinion" } as const;
const GROUPED_AT = { bug: "bug_grouped_at", usage: "usage_grouped_at", opinion: "opinion_grouped_at" } as const;
function groupedAt(nature: GroupedNature, value: string | null): Database["public"]["Tables"]["feedbacks"]["Update"] {
  const patch: Database["public"]["Tables"]["feedbacks"]["Update"] = {};
  patch[GROUPED_AT[nature]] = value;
  return patch;
}
const hasNature = (f: Feedback, nature: GroupedNature) => (nature === "bug" ? f.isBug : nature === "usage" ? f.isUsageQuestion : f.isOpinion);

/* ---------- Waiting to be grouped ---------- */

/** Oldest first: triaged feedbacks of this nature not grouped yet. */
export async function listFeedbacksToGroup(nature: GroupedNature, limit: number): Promise<GroupingInput[]> {
  if (!isAdminConfigured()) {
    const grouped = memory().grouped[nature];
    return memoryFeedbacks()
      .filter((f) => f.triagedAt && hasNature(f, nature) && !grouped[f.id])
      .sort((a, b) => (a.triagedAt ?? "").localeCompare(b.triagedAt ?? ""))
      .slice(0, limit)
      .map((f) => ({ id: f.id, source: f.source, subject: f.subject, body: f.body, rating: f.rating, bugSummary: f.bugSummary, moduleId: f.moduleId, featureId: f.featureId, triagedAt: f.triagedAt }));
  }
  const { data, error } = await createAdminClient()
    .from("feedbacks")
    .select("id, source, subject, body, rating, bug_summary, module_id, feature_id, triaged_at")
    .eq(FLAG[nature], true)
    .not("triaged_at", "is", null)
    .is(GROUPED_AT[nature], null)
    .order("triaged_at", { ascending: true })
    .limit(limit);
  if (error) throw new Error(error.message);
  return data.map((f) => ({ id: f.id, source: f.source, subject: f.subject, body: f.body, rating: f.rating, bugSummary: f.bug_summary, moduleId: f.module_id, featureId: f.feature_id, triagedAt: f.triaged_at }));
}

/** Marks the feedbacks as being grouped; returns those no other run took first. */
export async function claimForGrouping(nature: GroupedNature, ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const now = new Date().toISOString();
  if (!isAdminConfigured()) {
    const grouped = memory().grouped[nature];
    const claimed = ids.filter((id) => !grouped[id]);
    for (const id of claimed) grouped[id] = now;
    return claimed;
  }
  const { data, error } = await createAdminClient()
    .from("feedbacks")
    .update(groupedAt(nature, now))
    .in("id", ids)
    .is(GROUPED_AT[nature], null)
    .select("id");
  if (error) throw new Error(error.message);
  return data.map((r) => r.id);
}

/** The grouping failed: the next run takes them again. */
export async function releaseGrouping(nature: GroupedNature, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  if (!isAdminConfigured()) {
    for (const id of ids) delete memory().grouped[nature][id];
    return;
  }
  const { error } = await createAdminClient().from("feedbacks").update(groupedAt(nature, null)).in("id", ids);
  if (error) throw new Error(error.message);
}

/* ---------- Written by the grouping ---------- */

/** The most recently active topics of this nature, for the grouping call. */
export async function listTopicBriefs(nature: GroupedNature): Promise<TopicBrief[]> {
  if (!isAdminConfigured()) {
    return memory()
      .topics.filter((t) => t.nature === nature)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, MAX_EXISTING_TOPICS)
      .map(({ id, title, problem, moduleId, featureId }) => ({ id, title, problem, moduleId, featureId }));
  }
  const { data, error } = await createAdminClient()
    .from("topics")
    .select("id, title, problem, module_id, feature_id")
    .eq("nature", nature)
    .order("updated_at", { ascending: false })
    .limit(MAX_EXISTING_TOPICS);
  if (error) throw new Error(error.message);
  return data.map((t) => ({ id: t.id, title: t.title, problem: t.problem, moduleId: t.module_id, featureId: t.feature_id }));
}

export async function createTopic(draft: TopicDraft): Promise<string> {
  if (!isAdminConfigured()) {
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    memory().topics.push({ id, ...draft, alertedAt: null, createdAt: now, updatedAt: now });
    return id;
  }
  const { data, error } = await createAdminClient()
    .from("topics")
    .insert({
      nature: draft.nature,
      title: draft.title,
      problem: draft.problem,
      summary: draft.summary,
      module_id: draft.moduleId,
      feature_id: draft.featureId,
      grouping_confidence: draft.groupingConfidence,
      grouping_differences: draft.groupingDifferences,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return data.id;
}

/** New feedbacks on an existing topic: the summary follows, the title stays. */
export async function refreshTopic(id: string, update: { summary: string | null; groupingConfidence: GroupingConfidence; groupingDifferences: string | null }): Promise<void> {
  if (!isAdminConfigured()) {
    const topic = memory().topics.find((t) => t.id === id);
    if (!topic) return;
    if (update.summary) topic.summary = update.summary;
    topic.groupingConfidence = update.groupingConfidence;
    topic.groupingDifferences = update.groupingDifferences ?? topic.groupingDifferences;
    topic.updatedAt = new Date().toISOString();
    return;
  }
  const { error } = await createAdminClient()
    .from("topics")
    .update({
      ...(update.summary ? { summary: update.summary } : {}),
      grouping_confidence: update.groupingConfidence,
      ...(update.groupingDifferences ? { grouping_differences: update.groupingDifferences } : {}),
    })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export async function addTopicSources(topicId: string, sources: PlannedSource[]): Promise<number> {
  if (sources.length === 0) return 0;
  if (!isAdminConfigured()) {
    const store = memory();
    let added = 0;
    for (const s of sources) {
      if (store.links.some((l) => l.topicId === topicId && l.feedbackId === s.feedbackId)) continue;
      store.links.push({ topicId, feedbackId: s.feedbackId, quote: s.quote, tone: s.tone });
      added++;
    }
    return added;
  }
  const { data, error } = await createAdminClient()
    .from("topic_feedbacks")
    .upsert(
      sources.map((s) => ({ topic_id: topicId, feedback_id: s.feedbackId, quote: s.quote, tone: s.tone })),
      { onConflict: "topic_id,feedback_id", ignoreDuplicates: true },
    )
    .select("feedback_id");
  if (error) throw new Error(error.message);
  return data.length;
}

/* ---------- Read by the Sujets view ---------- */

type RawSource = Omit<TopicSource, "tone"> & { tone: Tone | null };

function sourceOf(f: Feedback, quote: string, tone: Tone | null): RawSource {
  return {
    feedbackId: f.id,
    quote,
    tone,
    source: f.source,
    authorName: f.authorName,
    authorEmail: f.authorEmail,
    subject: f.subject,
    body: f.body,
    rating: f.rating,
    receivedAt: f.receivedAt,
    sourceUrl: f.sourceUrl,
    isCritical: f.isCritical,
    churnRisk: f.churnRisk,
    churnSignal: f.churnSignal,
  };
}

/** Everything else is computed from the sources. */
export function topicFrom(
  base: Omit<Topic, "sources" | "stats" | "companies" | "critical" | "churnRisks" | "tones">,
  sources: TopicSource[],
  now = Date.now(),
): Topic {
  const tones: Record<Tone, number> = { positive: 0, negative: 0, mixed: 0 };
  for (const s of sources) if (s.tone) tones[s.tone]++;
  return {
    ...base,
    sources: [...sources].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt)),
    stats: computeStats(sources, now),
    companies: countCompanies(sources),
    critical: base.nature === "bug" && sources.some((s) => s.isCritical),
    churnRisks: new Set(sources.filter((s) => s.churnRisk).map(companyKey)).size,
    tones,
  };
}

export async function listTopics(nature: TopicNature, now = Date.now()): Promise<Topic[]> {
  if (!isAdminConfigured()) {
    const feedbacks = new Map(memoryFeedbacks().map((f) => [f.id, f]));
    if (nature === "request") {
      const evolutions = await listEvolutions();
      return evolutions.map((e) =>
        topicFrom(
          {
            id: e.id,
            nature,
            title: e.title,
            problem: e.problem,
            summary: e.summary,
            moduleId: e.moduleId,
            featureId: e.featureId,
            groupingConfidence: e.groupingConfidence,
            groupingDifferences: e.groupingDifferences,
            createdAt: e.createdAt,
            updatedAt: e.updatedAt,
            alertedAt: null,
            evolutionStatus: e.status,
          },
          e.sources.flatMap((s) => {
            const f = feedbacks.get(s.feedbackId);
            return f ? [sourceOf(f, s.quote, null)] : [];
          }),
          now,
        ),
      );
    }
    const store = memory();
    return store.topics
      .filter((t) => t.nature === nature)
      .map((t) =>
        topicFrom(
          { ...t, evolutionStatus: null },
          store.links.filter((l) => l.topicId === t.id).flatMap((l) => {
            const f = feedbacks.get(l.feedbackId);
            return f ? [sourceOf(f, l.quote, l.tone)] : [];
          }),
          now,
        ),
      );
  }

  const { data, error } = await createAdminClient()
    .from("topics")
    .select(
      "id, nature, title, problem, summary, module_id, feature_id, grouping_confidence, grouping_differences, created_at, updated_at, alerted_at, evolutions(status), topic_feedbacks(quote, tone, feedbacks(id, source, author_name, author_email, subject, body, rating, received_at, source_url, is_critical, churn_risk, churn_signal))",
    )
    .eq("nature", nature)
    .order("updated_at", { ascending: false });
  if (error) throw new Error(error.message);
  return data.map((row) => {
    const evolution = (Array.isArray(row.evolutions) ? row.evolutions[0] : row.evolutions) as { status: EvolutionStatus } | null;
    return topicFrom(
      {
        id: row.id,
        nature: row.nature,
        title: row.title,
        problem: row.problem,
        summary: row.summary,
        moduleId: row.module_id,
        featureId: row.feature_id,
        groupingConfidence: row.grouping_confidence,
        groupingDifferences: row.grouping_differences,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        alertedAt: row.alerted_at,
        evolutionStatus: evolution?.status ?? null,
      },
      row.topic_feedbacks.flatMap((l) =>
        l.feedbacks
          ? [
              {
                feedbackId: l.feedbacks.id,
                quote: l.quote,
                tone: l.tone,
                source: l.feedbacks.source,
                authorName: l.feedbacks.author_name,
                authorEmail: l.feedbacks.author_email,
                subject: l.feedbacks.subject,
                body: l.feedbacks.body,
                rating: l.feedbacks.rating,
                receivedAt: l.feedbacks.received_at,
                sourceUrl: l.feedbacks.source_url,
                isCritical: l.feedbacks.is_critical,
                churnRisk: l.feedbacks.churn_risk,
                churnSignal: l.feedbacks.churn_signal,
              },
            ]
          : [],
      ),
      now,
    );
  });
}

/** How many feedbacks of each nature wait for a grouping (requests: for an analysis). */
export async function countWaiting(): Promise<Record<GroupedNature, number>> {
  if (!isAdminConfigured()) {
    const grouped = memory().grouped;
    const all = memoryFeedbacks().filter((f) => f.triagedAt);
    return {
      bug: all.filter((f) => f.isBug && !grouped.bug[f.id]).length,
      usage: all.filter((f) => f.isUsageQuestion && !grouped.usage[f.id]).length,
      opinion: all.filter((f) => f.isOpinion && !grouped.opinion[f.id]).length,
    };
  }
  const client = createAdminClient();
  const count = async (nature: GroupedNature) => {
    const { count: value, error } = await client
      .from("feedbacks")
      .select("id", { count: "exact", head: true })
      .eq(FLAG[nature], true)
      .not("triaged_at", "is", null)
      .is(GROUPED_AT[nature], null);
    if (error) throw new Error(error.message);
    return value ?? 0;
  };
  const [bug, usage, opinion] = await Promise.all([count("bug"), count("usage"), count("opinion")]);
  return { bug, usage, opinion };
}

/* ---------- Critical-bug alerts: one per topic ---------- */

export interface BugTopicToAlert {
  topicId: string;
  title: string;
  alertedAt: string | null;
  /** Critical reports grouped into the topic, waiting for an alert decision. */
  pending: Feedback[];
  /** Every report of the topic: for the counts in the message. */
  reports: Pick<Feedback, "id" | "authorEmail" | "authorName" | "alertedAt">[];
}

/**
 * Critical bugs grouped since `sinceIso` whose alert hasn't been decided
 * (neither sent nor grouped), by topic. Not grouped yet = not listed: the
 * alert waits for the grouping.
 */
export async function listBugTopicsToAlert(sinceIso: string, pendingCritical: Feedback[]): Promise<BugTopicToAlert[]> {
  const candidates = pendingCritical.filter((f) => f.triagedAt && f.triagedAt >= sinceIso);
  if (candidates.length === 0) return [];

  if (!isAdminConfigured()) {
    const store = memory();
    const feedbacks = new Map(memoryFeedbacks().map((f) => [f.id, f]));
    const byTopic = new Map<string, BugTopicToAlert>();
    for (const f of candidates) {
      const link = store.links.find((l) => l.feedbackId === f.id && store.topics.some((t) => t.id === l.topicId && t.nature === "bug"));
      if (!link) continue;
      const topic = store.topics.find((t) => t.id === link.topicId)!;
      const entry =
        byTopic.get(topic.id) ??
        byTopic
          .set(topic.id, {
            topicId: topic.id,
            title: topic.title,
            alertedAt: topic.alertedAt,
            pending: [],
            reports: store.links.filter((l) => l.topicId === topic.id).flatMap((l) => (feedbacks.get(l.feedbackId) ? [feedbacks.get(l.feedbackId)!] : [])),
          })
          .get(topic.id)!;
      entry.pending.push(f);
    }
    return [...byTopic.values()];
  }

  const client = createAdminClient();
  const { data: links, error } = await client
    .from("topic_feedbacks")
    .select("topic_id, feedback_id, topics!inner(nature, title, alerted_at)")
    .in("feedback_id", candidates.map((f) => f.id))
    .eq("topics.nature", "bug");
  if (error) throw new Error(error.message);
  const topicIds = [...new Set(links.map((l) => l.topic_id))];
  const { data: all, error: allError } = await client
    .from("topic_feedbacks")
    .select("topic_id, feedbacks(id, author_email, author_name, alerted_at)")
    .in("topic_id", topicIds.length ? topicIds : ["00000000-0000-0000-0000-000000000000"]);
  if (allError) throw new Error(allError.message);
  return topicIds.map((topicId) => {
    const own = links.filter((l) => l.topic_id === topicId);
    const topic = (Array.isArray(own[0]!.topics) ? own[0]!.topics[0] : own[0]!.topics) as { title: string; alerted_at: string | null };
    return {
      topicId,
      title: topic.title,
      alertedAt: topic.alerted_at,
      pending: candidates.filter((f) => own.some((l) => l.feedback_id === f.id)),
      reports: all
        .filter((l) => l.topic_id === topicId && l.feedbacks)
        .map((l) => ({ id: l.feedbacks!.id, authorEmail: l.feedbacks!.author_email, authorName: l.feedbacks!.author_name, alertedAt: l.feedbacks!.alerted_at })),
    };
  });
}

/** Marks the topic as alerted unless it was in the last `windowMs`; false if it was (or another run got there first). */
export async function claimTopicAlert(topicId: string, sinceIso: string): Promise<boolean> {
  const now = new Date().toISOString();
  if (!isAdminConfigured()) {
    const topic = memory().topics.find((t) => t.id === topicId);
    if (!topic || (topic.alertedAt && topic.alertedAt >= sinceIso)) return false;
    topic.alertedAt = now;
    return true;
  }
  const { data, error } = await createAdminClient()
    .from("topics")
    .update({ alerted_at: now })
    .eq("id", topicId)
    .or(`alerted_at.is.null,alerted_at.lt.${sinceIso}`)
    .select("id");
  if (error) throw new Error(error.message);
  return data.length > 0;
}

/** Sending failed: back to the previous alert date, the next run retries. */
export async function releaseTopicAlert(topicId: string, previous: string | null): Promise<void> {
  if (!isAdminConfigured()) {
    const topic = memory().topics.find((t) => t.id === topicId);
    if (topic) topic.alertedAt = previous;
    return;
  }
  const { error } = await createAdminClient().from("topics").update({ alerted_at: previous }).eq("id", topicId);
  if (error) throw new Error(error.message);
}
