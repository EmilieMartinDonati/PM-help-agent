import "server-only";
import { createAdminClient, isAdminConfigured } from "@/lib/supabase/admin";
import type { Database, Json } from "@/lib/supabase/database.types";

type Tables<T extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][T]["Row"];
import { inCategory, type Feedback, type FeedbackCategory, type IngestResult, type NewFeedback } from "./types";

/*
 * Storage for feedbacks. Uses Supabase when the keys are set; otherwise an
 * in-memory store, so the demo works without a database (data is lost when
 * the dev server restarts, and isn't shared between serverless instances).
 */

export interface EmailSyncState {
  mailbox: string;
  uidValidity: number;
  lastUid: number;
  lastSyncedAt: string;
}

interface MemoryStore {
  feedbacks: Feedback[];
  syncStates: Map<string, EmailSyncState>;
}

const globalStore = globalThis as unknown as { __feedbackStore?: MemoryStore };
function memory(): MemoryStore {
  globalStore.__feedbackStore ??= { feedbacks: [], syncStates: new Map() };
  return globalStore.__feedbackStore;
}

const FEEDBACK_COLUMNS =
  "id, source, external_id, author_name, author_email, subject, body, rating, received_at, source_url, triaged_at, is_bug, is_feature_request, is_usage_question, is_opinion, churn_risk, churn_signal, module_id, feature_id, is_blocking, is_critical, bug_status, alerted_at, analyzed, bug_summary, alert_grouped_with, triage_rules_version";

/** Every column except the raw payload, created_at and the grouping dates (not needed by the app; topics/_lib/store.ts reads those). */
type FeedbackRow = Omit<Tables<"feedbacks">, "raw" | "created_at" | "bug_grouped_at" | "usage_grouped_at" | "opinion_grouped_at">;

function toFeedback(row: FeedbackRow): Feedback {
  return {
    id: row.id,
    source: row.source,
    externalId: row.external_id,
    authorName: row.author_name,
    authorEmail: row.author_email,
    subject: row.subject,
    body: row.body,
    rating: row.rating,
    receivedAt: row.received_at,
    sourceUrl: row.source_url,
    triagedAt: row.triaged_at,
    isBug: row.is_bug,
    isFeatureRequest: row.is_feature_request,
    isUsageQuestion: row.is_usage_question,
    isOpinion: row.is_opinion,
    churnRisk: row.churn_risk,
    churnSignal: row.churn_signal,
    moduleId: row.module_id,
    featureId: row.feature_id,
    isBlocking: row.is_blocking,
    isCritical: row.is_critical,
    bugStatus: row.bug_status,
    alertedAt: row.alerted_at,
    analyzed: row.analyzed,
    bugSummary: row.bug_summary,
    alertGroupedWith: row.alert_grouped_with,
    triageRulesVersion: row.triage_rules_version,
  };
}

export function isFeedbackStorePersistent(): boolean {
  return isAdminConfigured();
}

export async function insertFeedbacks(items: NewFeedback[]): Promise<IngestResult> {
  if (items.length === 0) return { received: 0, inserted: 0 };

  if (!isAdminConfigured()) {
    const store = memory();
    let inserted = 0;
    for (const item of items) {
      const exists = store.feedbacks.some((f) => f.source === item.source && f.externalId === item.externalId);
      if (exists) continue;
      store.feedbacks.push({
        id: crypto.randomUUID(),
        source: item.source,
        externalId: item.externalId,
        authorName: item.authorName,
        authorEmail: item.authorEmail,
        subject: item.subject,
        body: item.body,
        rating: item.rating,
        receivedAt: item.receivedAt,
        sourceUrl: item.sourceUrl,
        triagedAt: null,
        isBug: false,
        isFeatureRequest: false,
        isUsageQuestion: false,
        isOpinion: false,
        churnRisk: false,
        churnSignal: null,
        moduleId: null,
        featureId: null,
        isBlocking: null,
        isCritical: false,
        bugStatus: null,
        alertedAt: null,
        bugSummary: null,
        alertGroupedWith: null,
        triageRulesVersion: null,
        analyzed: false,
      });
      inserted++;
    }
    return { received: items.length, inserted };
  }

  const rows = items.map((item) => ({
    source: item.source,
    external_id: item.externalId,
    author_name: item.authorName,
    author_email: item.authorEmail,
    subject: item.subject,
    body: item.body,
    rating: item.rating,
    received_at: item.receivedAt,
    source_url: item.sourceUrl,
    raw: (item.raw ?? {}) as Json,
  }));
  const { data, error } = await createAdminClient()
    .from("feedbacks")
    .upsert(rows, { onConflict: "source,external_id", ignoreDuplicates: true })
    .select("id");
  if (error) throw new Error(`Impossible d'enregistrer les feedbacks : ${error.message}`);
  return { received: items.length, inserted: data.length };
}

export const FEEDBACK_PAGE_SIZE = 20;

export interface FeedbackPage {
  items: Feedback[];
  hasMore: boolean;
}

/** Newest first, one page at a time, optionally for one category (inCategory, types.ts) or one channel. */
export async function listFeedbackPage({
  source,
  category,
  pending = false,
  offset = 0,
  limit = FEEDBACK_PAGE_SIZE,
}: {
  source?: Feedback["source"];
  category?: FeedbackCategory;
  pending?: boolean;
  offset?: number;
  limit?: number;
}): Promise<FeedbackPage> {
  if (!isAdminConfigured()) {
    const all = memory()
      .feedbacks.filter((f) => (!source || f.source === source) && (!category || inCategory(f, category, pending)))
      .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt) || b.id.localeCompare(a.id));
    return { items: all.slice(offset, offset + limit), hasMore: all.length > offset + limit };
  }
  let query = createAdminClient()
    .from("feedbacks")
    .select(FEEDBACK_COLUMNS)
    .order("received_at", { ascending: false })
    .order("id", { ascending: false });
  if (source) query = query.eq("source", source);
  // Same rules as inCategory.
  if (category === "requests") query = query.eq("is_feature_request", true);
  if (category === "requests" && pending) query = query.eq("analyzed", false);
  if (category === "bugs") query = query.eq("is_bug", true).eq("is_critical", false);
  if (category === "critical") query = query.eq("is_critical", true);
  if (category === "usage") query = query.eq("is_usage_question", true);
  if (category === "opinions") query = query.eq("is_opinion", true);
  if (category === "other") query = query.eq("is_bug", false).eq("is_feature_request", false).eq("is_usage_question", false).eq("is_opinion", false);
  // One extra row tells whether there is a next page.
  const { data, error } = await query.range(offset, offset + limit);
  if (error) throw new Error(`Impossible de charger les feedbacks : ${error.message}`);
  return { items: data.slice(0, limit).map(toFeedback), hasMore: data.length > limit };
}

export interface FeedbackCounts {
  total: number;
  bySource: Record<Feedback["source"], number>;
  bugs: number;
  critical: number;
  alerted: number;
  grouped: number;
  pendingTriage: number;
  /** Bugs that are not critical (the Bugs tab; `bugs` counts them all). */
  nonCriticalBugs: number;
  /** Feature requests, and those not yet grouped into an evolution. */
  requests: number;
  pendingRequests: number;
  usage: number;
  opinions: number;
  /** None of the natures (not yet triaged included). */
  other: number;
}

/** Counters over every feedback, not only the loaded page. */
export async function getFeedbackCounts(): Promise<FeedbackCounts> {
  if (!isAdminConfigured()) {
    const all = memory().feedbacks;
    return {
      total: all.length,
      bySource: {
        email: all.filter((f) => f.source === "email").length,
        trustpilot: all.filter((f) => f.source === "trustpilot").length,
        gorgias: all.filter((f) => f.source === "gorgias").length,
      },
      bugs: all.filter((f) => f.isBug).length,
      critical: all.filter((f) => f.isCritical).length,
      alerted: all.filter((f) => f.alertedAt).length,
      grouped: all.filter((f) => f.alertGroupedWith).length,
      pendingTriage: all.filter((f) => !f.triagedAt).length,
      nonCriticalBugs: all.filter((f) => inCategory(f, "bugs")).length,
      requests: all.filter((f) => inCategory(f, "requests")).length,
      pendingRequests: all.filter((f) => inCategory(f, "requests", true)).length,
      usage: all.filter((f) => inCategory(f, "usage")).length,
      opinions: all.filter((f) => inCategory(f, "opinions")).length,
      other: all.filter((f) => inCategory(f, "other")).length,
    };
  }
  const client = createAdminClient();
  const count = async (build: (q: ReturnType<typeof base>) => ReturnType<typeof base>) => {
    const { count: value, error } = await build(base());
    if (error) throw new Error(error.message);
    return value ?? 0;
  };
  const base = () => client.from("feedbacks").select("id", { count: "exact", head: true });
  const [total, email, trustpilot, gorgias, bugs, critical, alerted, grouped, pendingTriage, nonCriticalBugs, requests, pendingRequests, usage, opinions, other] = await Promise.all([
    count((q) => q),
    count((q) => q.eq("source", "email")),
    count((q) => q.eq("source", "trustpilot")),
    count((q) => q.eq("source", "gorgias")),
    count((q) => q.eq("is_bug", true)),
    count((q) => q.eq("is_critical", true)),
    count((q) => q.not("alerted_at", "is", null)),
    count((q) => q.not("alert_grouped_with", "is", null)),
    count((q) => q.is("triaged_at", null)),
    count((q) => q.eq("is_bug", true).eq("is_critical", false)),
    count((q) => q.eq("is_feature_request", true)),
    count((q) => q.eq("is_feature_request", true).eq("analyzed", false)),
    count((q) => q.eq("is_usage_question", true)),
    count((q) => q.eq("is_opinion", true)),
    count((q) => q.eq("is_bug", false).eq("is_feature_request", false).eq("is_usage_question", false).eq("is_opinion", false)),
  ]);
  return {
    total,
    bySource: { email, trustpilot, gorgias },
    bugs,
    critical,
    alerted,
    grouped,
    pendingTriage,
    nonCriticalBugs,
    requests,
    pendingRequests,
    usage,
    opinions,
    other,
  };
}

export async function countFeedbacks(source: Feedback["source"]): Promise<number> {
  if (!isAdminConfigured()) return memory().feedbacks.filter((f) => f.source === source).length;
  const { count, error } = await createAdminClient()
    .from("feedbacks")
    .select("id", { count: "exact", head: true })
    .eq("source", source);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export async function getEmailSyncState(mailbox: string): Promise<EmailSyncState | null> {
  if (!isAdminConfigured()) return memory().syncStates.get(mailbox) ?? null;
  const { data, error } = await createAdminClient()
    .from("email_sync_state")
    .select("mailbox, uid_validity, last_uid, last_synced_at")
    .eq("mailbox", mailbox)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data
    ? { mailbox: data.mailbox, uidValidity: data.uid_validity, lastUid: data.last_uid, lastSyncedAt: data.last_synced_at }
    : null;
}

export async function saveEmailSyncState(state: EmailSyncState): Promise<void> {
  if (!isAdminConfigured()) {
    memory().syncStates.set(state.mailbox, state);
    return;
  }
  const { error } = await createAdminClient().from("email_sync_state").upsert({
    mailbox: state.mailbox,
    uid_validity: state.uidValidity,
    last_uid: state.lastUid,
    last_synced_at: state.lastSyncedAt,
  });
  if (error) throw new Error(error.message);
}

/* ---------- Triage ---------- */

export interface TriageUpdate {
  feedbackId: string;
  isBug: boolean;
  isFeatureRequest: boolean;
  isUsageQuestion: boolean;
  isOpinion: boolean;
  churnRisk: boolean;
  churnSignal: string | null;
  bugSummary: string | null;
  moduleId: string | null;
  featureId: string | null;
  isBlocking: boolean | null;
  isCritical: boolean;
  /** Version of the agent rules used for this triage. */
  rulesVersion: string;
}

/** Oldest first, so nothing waits forever. */
export async function listUntriaged(limit: number): Promise<Feedback[]> {
  if (!isAdminConfigured()) {
    return memory()
      .feedbacks.filter((f) => f.triagedAt === null)
      .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt))
      .slice(0, limit);
  }
  const { data, error } = await createAdminClient()
    .from("feedbacks")
    .select(FEEDBACK_COLUMNS)
    .is("triaged_at", null)
    .order("received_at", { ascending: true })
    .limit(limit);
  if (error) throw new Error(error.message);
  return data.map(toFeedback);
}

/** Saves a triage unless another run already triaged this feedback. Returns false in that case. */
export async function saveTriage(update: TriageUpdate): Promise<boolean> {
  const now = new Date().toISOString();
  if (!isAdminConfigured()) {
    const feedback = memory().feedbacks.find((f) => f.id === update.feedbackId);
    if (!feedback || feedback.triagedAt !== null) return false;
    Object.assign(feedback, {
      triagedAt: now,
      isBug: update.isBug,
      isFeatureRequest: update.isFeatureRequest,
      isUsageQuestion: update.isUsageQuestion,
      isOpinion: update.isOpinion,
      churnRisk: update.churnRisk,
      churnSignal: update.churnSignal,
      bugSummary: update.bugSummary,
      moduleId: update.moduleId,
      featureId: update.featureId,
      isBlocking: update.isBlocking,
      isCritical: update.isCritical,
      bugStatus: update.isBug ? "new" : null,
      triageRulesVersion: update.rulesVersion,
    });
    return true;
  }
  const { data, error } = await createAdminClient()
    .from("feedbacks")
    .update({
      triaged_at: now,
      is_bug: update.isBug,
      is_feature_request: update.isFeatureRequest,
      is_usage_question: update.isUsageQuestion,
      is_opinion: update.isOpinion,
      churn_risk: update.churnRisk,
      churn_signal: update.churnSignal,
      bug_summary: update.bugSummary,
      module_id: update.moduleId,
      feature_id: update.featureId,
      is_blocking: update.isBlocking,
      is_critical: update.isCritical,
      bug_status: update.isBug ? "new" : null,
      triage_rules_version: update.rulesVersion,
    })
    .eq("id", update.feedbackId)
    .is("triaged_at", null)
    .select("id");
  if (error) throw new Error(error.message);
  return data.length > 0;
}

/* ---------- Critical-bug alerts ---------- */

/** Critical bugs triaged since `sinceIso` whose alert hasn't gone out (or was retried). */
export async function listPendingAlerts(sinceIso: string): Promise<Feedback[]> {
  if (!isAdminConfigured()) {
    return memory()
      .feedbacks.filter((f) => f.isCritical && !f.alertedAt && !f.alertGroupedWith && f.triagedAt && f.triagedAt >= sinceIso)
      .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
  }
  const { data, error } = await createAdminClient()
    .from("feedbacks")
    .select(FEEDBACK_COLUMNS)
    .eq("is_critical", true)
    .is("alerted_at", null)
    .is("alert_grouped_with", null)
    .gte("triaged_at", sinceIso)
    .order("received_at", { ascending: true });
  if (error) throw new Error(error.message);
  return data.map(toFeedback);
}

/** Marks the alert as being sent; false if another run got there first. */
export async function claimAlert(feedbackId: string): Promise<boolean> {
  const now = new Date().toISOString();
  if (!isAdminConfigured()) {
    const feedback = memory().feedbacks.find((f) => f.id === feedbackId);
    if (!feedback || feedback.alertedAt || feedback.alertGroupedWith) return false;
    feedback.alertedAt = now;
    return true;
  }
  const { data, error } = await createAdminClient()
    .from("feedbacks")
    .update({ alerted_at: now })
    .eq("id", feedbackId)
    .is("alerted_at", null)
    .is("alert_grouped_with", null)
    .select("id");
  if (error) throw new Error(error.message);
  return data.length > 0;
}

/** Sending failed: let the next run retry. */
export async function releaseAlert(feedbackId: string): Promise<void> {
  if (!isAdminConfigured()) {
    const feedback = memory().feedbacks.find((f) => f.id === feedbackId);
    if (feedback) feedback.alertedAt = null;
    return;
  }
  const { error } = await createAdminClient().from("feedbacks").update({ alerted_at: null }).eq("id", feedbackId);
  if (error) throw new Error(error.message);
}

/** Covered by an alert already sent for the same module. */
export async function groupAlert(feedbackId: string, withFeedbackId: string): Promise<void> {
  if (!isAdminConfigured()) {
    const feedback = memory().feedbacks.find((f) => f.id === feedbackId);
    if (feedback) feedback.alertGroupedWith = withFeedbackId;
    return;
  }
  const { error } = await createAdminClient()
    .from("feedbacks")
    .update({ alert_grouped_with: withFeedbackId })
    .eq("id", feedbackId)
    .is("alerted_at", null);
  if (error) throw new Error(error.message);
}

/* ---------- Feature requests waiting for the Evolutions analysis ---------- */

/** Oldest first. */
export async function listPendingRequests(limit: number): Promise<Feedback[]> {
  if (!isAdminConfigured()) {
    return memory()
      .feedbacks.filter((f) => f.isFeatureRequest && !f.analyzed)
      .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt))
      .slice(0, limit);
  }
  const { data, error } = await createAdminClient()
    .from("feedbacks")
    .select(FEEDBACK_COLUMNS)
    .eq("is_feature_request", true)
    .eq("analyzed", false)
    .order("received_at", { ascending: true })
    .limit(limit);
  if (error) throw new Error(error.message);
  return data.map(toFeedback);
}

export async function countPendingRequests(): Promise<{ count: number; oldestAt: string | null }> {
  if (!isAdminConfigured()) {
    const pending = memory().feedbacks.filter((f) => f.isFeatureRequest && !f.analyzed);
    return { count: pending.length, oldestAt: pending.map((f) => f.receivedAt).sort()[0] ?? null };
  }
  const client = createAdminClient();
  const [{ count, error }, oldest] = await Promise.all([
    client.from("feedbacks").select("id", { count: "exact", head: true }).eq("is_feature_request", true).eq("analyzed", false),
    client
      .from("feedbacks")
      .select("received_at")
      .eq("is_feature_request", true)
      .eq("analyzed", false)
      .order("received_at", { ascending: true })
      .limit(1),
  ]);
  if (error || oldest.error) throw new Error((error ?? oldest.error)!.message);
  return { count: count ?? 0, oldestAt: oldest.data[0]?.received_at ?? null };
}

export async function markAnalyzed(feedbackIds: string[]): Promise<void> {
  if (feedbackIds.length === 0) return;
  if (!isAdminConfigured()) {
    memory().feedbacks.forEach((f) => {
      if (feedbackIds.includes(f.id) && f.isFeatureRequest) f.analyzed = true;
    });
    return;
  }
  const { error } = await createAdminClient()
    .from("feedbacks")
    .update({ analyzed: true })
    .in("id", feedbackIds)
    .eq("is_feature_request", true);
  if (error) throw new Error(error.message);
}

/** For the in-memory evolutions store (demo mode without Supabase). */
export function memoryFeedbacks(): Feedback[] {
  return memory().feedbacks;
}
