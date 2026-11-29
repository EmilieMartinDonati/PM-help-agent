import "server-only";
import { memoryFeedbacks } from "@/app/issues/_lib/store";
import { createAdminClient, isAdminConfigured } from "@/lib/supabase/admin";
import { alignmentInForce, applyAlignment, applyAnalysis, applyPoEdit, inForce, riceInForce, parseFields, parseOverrides, resolveReview, sizeOfEffort, type CorrectableField, type CorrectionEvent, type CorrectionState, type EffortSize } from "./corrections";
import { getStrategy } from "@/app/configuration/_lib/strategy-store";
import { computeStats, effortFromSize } from "./rice";
import { clarityOf, combineRequestSignals, countCompanies, isRequestSignals, isRiceSignals, legacySignals, requestSignalsFromLegacy, type Clarity, type RequestSignals, type RiceSignals } from "./rice-signals";
import type { Json } from "@/lib/supabase/database.types";
import type { RiceSource } from "./rice-source";
import type { EvolutionProposal } from "./analysis-plan";
import type { AnalysisRun, Evolution, EvolutionKind, EvolutionSource, EvolutionStatus, GroupingConfidence, Rice, RiceField, StrategicFit } from "./types";

/*
 * Storage for evolutions and analysis runs: Supabase when configured,
 * otherwise in memory (demo mode, lost when the dev server restarts).
 *
 * In Supabase an evolution is two rows with the same id: its topic (topics:
 * title, description, module, grouping; topic_feedbacks: its feedbacks) and
 * its arbitration (evolutions: RICE, PO corrections, strategy, status). The
 * rest of the app only sees the Evolution aggregate.
 */

type StoredEvolution = Omit<Evolution, "sources" | "stats" | "premiumRequests" | "churnRequests" | "premiumChurnRequests" | "criticity" | "companies" | "riceSource"> & { lastRunId: string | null };
interface StoredLink {
  evolutionId: string;
  feedbackId: string;
  quote: string;
  clarity: Clarity | null;
  signals: RequestSignals | null;
  runId: string | null;
  /** When the request was attached (topic_feedbacks.created_at). */
  linkedAt?: string;
}
interface MemoryStore {
  evolutions: StoredEvolution[];
  links: StoredLink[];
  runs: AnalysisRun[];
  corrections: RiceCorrection[];
  groupings: GroupingCorrection[];
}

const globalStore = globalThis as unknown as { __evolutionStore?: MemoryStore };
function memory(): MemoryStore {
  globalStore.__evolutionStore ??= { evolutions: [], links: [], runs: [], corrections: [], groupings: [] };
  globalStore.__evolutionStore.corrections ??= [];
  globalStore.__evolutionStore.groupings ??= [];
  return globalStore.__evolutionStore;
}

/** A row of rice_corrections: a PO decision with what the AI had proposed and from what. */
export interface RiceCorrection {
  evolutionId: string;
  field: CorrectableField | "reach";
  action: CorrectionEvent["action"];
  aiValue: string | null;
  previousValue: string | null;
  newValue: string | null;
  aiSignals: RiceSignals | null;
  aiEffortSize: string | null;
  aiRationale: string | null;
  /** For an alignment correction: the strategy text the AI judged against. */
  strategy: string | null;
  feedbackIds: string[];
  runId: string | null;
  createdAt: string;
}

export interface NewEvolution {
  title: string;
  problem: string;
  summary: string;
  kind: EvolutionKind;
  moduleId: string | null;
  featureId: string | null;
  rice: Omit<Rice, "reach">;
  signals: RiceSignals;
  effortSize: EffortSize;
  /** The LLM's own overall impact (control, not stored yet). */
  llmImpact?: number;
  riceRationale: string;
  groupingConfidence: GroupingConfidence;
  groupingDifferences: string | null;
}

/* ---------- Read ---------- */

const EVOLUTION_SELECT =
  "id, kind, status, rice_reach, rice_impact, rice_confidence, rice_effort, rice_rationale, rice_signals, ai_rice_signals, ai_effort_size, po_overrides, po_to_review, po_edited_fields, strategic_fit, strategic_fit_reason, strategy_version, estimated_at, estimated_requests, created_at, updated_at, last_run_id, analysis_runs!evolutions_last_run_id_fkey(model, started_at), topics!inner(title, problem, summary, module_id, feature_id, grouping_confidence, grouping_differences, updated_at, topic_feedbacks(quote, clarity, signals, created_at, feedbacks(id, source, author_name, author_email, subject, body, rating, received_at, source_url, churn_risk)))";

export async function listEvolutions(): Promise<Evolution[]> {
  if (!isAdminConfigured()) {
    const store = memory();
    const feedbacks = memoryFeedbacks();
    return store.evolutions.map((stored) => {
      const evolution: Omit<StoredEvolution, "lastRunId"> & { lastRunId?: string | null } = { ...stored };
      delete evolution.lastRunId;
      const sources: EvolutionSource[] = store.links
        .filter((l) => l.evolutionId === evolution.id)
        .flatMap((l) => {
          const f = feedbacks.find((x) => x.id === l.feedbackId);
          return f
            ? [{ feedbackId: f.id, quote: l.quote, clarity: l.clarity, signals: l.signals ?? null, source: f.source, authorName: f.authorName, authorEmail: f.authorEmail, subject: f.subject, body: f.body, rating: f.rating, receivedAt: f.receivedAt, sourceUrl: f.sourceUrl, linkedAt: l.linkedAt ?? null, churnRisk: f.churnRisk }]
            : [];
        });
      const run = store.runs.find((r) => r.id === stored.lastRunId);
      const riceSource = run ? { model: run.model, at: run.startedAt } : null;
      return withCurrentRules({ ...evolution, riceSource, sources, stats: computeStats(sources), premiumRequests: 0, churnRequests: sources.filter((s) => s.churnRisk).length, premiumChurnRequests: 0, criticity: null, companies: countCompanies(sources) });
    });
  }

  const { data, error } = await selectEvolutions();
  if (error) throw new Error(`Impossible de charger les évolutions : ${error.message}`);
  return data.map((row) => withCurrentRules(evolutionFromRow(row)));
}

/**
 * Impact and confidence follow from the signals in force: recomputed on read,
 * so a change of the rules (rice-signals.ts) shows at once, without waiting
 * for the next analysis of each evolution. Older evolutions without signals
 * keep their stored values.
 */
function withCurrentRules(input: Evolution): Evolution {
  // The alignment: the AI's, except the PO's correction.
  const e = { ...input, strategicFit: alignmentInForce(input.poOverrides, input.aiStrategicFit) };
  const own = e.aiSignals ?? e.signals;
  if (!own) return e;
  // The AI's signals, recombined from its requests with the current rules (requests linked
  // before the per-request signals stand in with the evolution's own).
  let aiSignals = own;
  if (e.sources.some((s) => s.signals)) {
    const details = combineRequestSignals(e.sources.map((s) => s.signals ?? requestSignalsFromLegacy(own)));
    const clarities = e.sources.map((s) => s.clarity);
    aiSignals = { ...own, ...legacySignals(details), details, clarity: clarities.some(Boolean) ? clarityOf(clarities) : own.clarity };
  }
  // Then the PO's corrections on top.
  const { signals, impact, confidence } = riceInForce({ aiSignals, aiEffortSize: e.aiEffortSize ?? sizeOfEffort(e.rice.effort), overrides: e.poOverrides, toReview: e.poToReview }, e.companies);
  return { ...e, aiSignals, signals, rice: { ...e.rice, impact, confidence } };
}

type EvolutionRow = NonNullable<Awaited<ReturnType<typeof selectEvolutions>>["data"]>[number];
const selectEvolutions = () => createAdminClient().from("evolutions").select(EVOLUTION_SELECT);

function evolutionFromRow(row: EvolutionRow): Evolution {
  const topic = row.topics;
  const sources: EvolutionSource[] = topic.topic_feedbacks.flatMap((link) =>
    link.feedbacks
      ? [
          {
            feedbackId: link.feedbacks.id,
            quote: link.quote,
            clarity: link.clarity,
            signals: isRequestSignals(link.signals) ? link.signals : null,
            source: link.feedbacks.source,
            authorName: link.feedbacks.author_name,
            authorEmail: link.feedbacks.author_email,
            subject: link.feedbacks.subject,
            body: link.feedbacks.body,
            rating: link.feedbacks.rating,
            receivedAt: link.feedbacks.received_at,
            sourceUrl: link.feedbacks.source_url,
            linkedAt: link.created_at,
            churnRisk: link.feedbacks.churn_risk,
          },
        ]
      : [],
  );
  return {
    id: row.id,
    title: topic.title,
    problem: topic.problem,
    summary: topic.summary,
    kind: row.kind,
    moduleId: topic.module_id,
    featureId: topic.feature_id,
    status: row.status,
    rice: {
      reach: row.rice_reach,
      impact: Number(row.rice_impact),
      confidence: Number(row.rice_confidence),
      effort: Number(row.rice_effort),
    },
    riceRationale: row.rice_rationale,
    signals: isRiceSignals(row.rice_signals) ? row.rice_signals : null,
    aiSignals: isRiceSignals(row.ai_rice_signals) ? row.ai_rice_signals : null,
    aiEffortSize: row.ai_effort_size,
    poOverrides: parseOverrides(row.po_overrides),
    poToReview: parseFields(row.po_to_review),
    riceSource: runSource(row.analysis_runs),
    groupingConfidence: topic.grouping_confidence,
    groupingDifferences: topic.grouping_differences,
    poEditedFields: row.po_edited_fields as RiceField[],
    createdAt: row.created_at,
    // Text edits touch the topic, RICE edits the evolution: the later one counts.
    updatedAt: topic.updated_at > row.updated_at ? topic.updated_at : row.updated_at,
    strategicFit: row.strategic_fit,
    aiStrategicFit: row.strategic_fit,
    strategicFitReason: row.strategic_fit_reason,
    strategyVersion: row.strategy_version,
    estimatedAt: row.estimated_at,
    estimatedRequests: row.estimated_requests,
    sources,
    stats: computeStats(sources),
    premiumRequests: 0,
    churnRequests: sources.filter((s) => s.churnRisk).length,
    premiumChurnRequests: 0,
    criticity: null,
    companies: countCompanies(sources),
  };
}

/** The embedded run (an object, or an array depending on how the relation is read). */
function runSource(run: unknown): RiceSource | null {
  const r = (Array.isArray(run) ? run[0] : run) as { model?: string | null; started_at?: string } | null | undefined;
  return r ? { model: r.model ?? null, at: r.started_at ?? null } : null;
}

/* ---------- Written by the analysis ---------- */

export async function createEvolution(input: NewEvolution, runId: string): Promise<string> {
  if (!isAdminConfigured()) {
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const { effortSize, llmImpact, ...rest } = input;
    void llmImpact; // not stored yet: a control measured by eval:rice
    memory().evolutions.push({
      id,
      ...rest,
      rice: { reach: null, ...input.rice },
      aiSignals: input.signals,
      aiEffortSize: effortSize,
      poOverrides: {},
      poToReview: [],
      status: "to_review",
      poEditedFields: [],
      strategicFit: null,
      aiStrategicFit: null,
      strategicFitReason: null,
      strategyVersion: null,
      // Grouped, not estimated yet: "Estimer" sets the RICE.
      estimatedAt: null,
      estimatedRequests: null,
      createdAt: now,
      updatedAt: now,
      lastRunId: runId,
    });
    return id;
  }
  // The topic first (the grouping), then its arbitration with the same id.
  const client = createAdminClient();
  const { data: topic, error: topicError } = await client
    .from("topics")
    .insert({
      nature: "request",
      title: input.title,
      problem: input.problem,
      summary: input.summary,
      module_id: input.moduleId,
      feature_id: input.featureId,
      grouping_confidence: input.groupingConfidence,
      grouping_differences: input.groupingDifferences,
      last_run_id: runId,
    })
    .select("id")
    .single();
  if (topicError) throw new Error(topicError.message);
  const { error } = await client
    .from("evolutions")
    .insert({
      id: topic.id,
      kind: input.kind,
      rice_impact: input.rice.impact,
      rice_confidence: input.rice.confidence,
      rice_effort: input.rice.effort,
      rice_rationale: input.riceRationale,
      rice_signals: input.signals as unknown as Json,
      ai_rice_signals: input.signals as unknown as Json,
      ai_effort_size: input.effortSize,
      last_run_id: runId,
    });
  if (error) {
    // No topic without its evolution.
    await client.from("topics").delete().eq("id", topic.id);
    throw new Error(error.message);
  }
  return topic.id;
}

/* ---------- AI proposal and PO corrections (corrections.ts) ---------- */

interface CorrectableRow {
  signals: RiceSignals | null;
  aiSignals: RiceSignals | null;
  aiEffortSize: EffortSize | null;
  effort: number;
  aiStrategicFit: StrategicFit | null;
  overrides: unknown;
  toReview: unknown;
}

/** null = no signals at all (very old analysis): nothing to correct. */
function correctionState(row: CorrectableRow, companies?: number): CorrectionState | null {
  const aiSignals = row.aiSignals ?? row.signals;
  if (!aiSignals) return null;
  return { aiSignals, aiEffortSize: row.aiEffortSize ?? sizeOfEffort(row.effort), aiAlignment: row.aiStrategicFit, companies, overrides: parseOverrides(row.overrides), toReview: parseFields(row.toReview) };
}

/** What is written: the values in force (impact and confidence computed from them) and the AI's apart. */
function correctedColumns(state: CorrectionState, companies: number) {
  const { signals, effortSize, impact, confidence } = riceInForce(state, companies);
  return {
    signals,
    rice: { impact, confidence, effort: effortFromSize(effortSize) },
    aiSignals: state.aiSignals,
    aiEffortSize: state.aiEffortSize,
    poOverrides: state.overrides,
    poToReview: state.toReview,
  };
}

function toDbColumns(c: ReturnType<typeof correctedColumns>) {
  return {
    rice_signals: c.signals as unknown as Json,
    rice_impact: c.rice.impact,
    rice_confidence: c.rice.confidence,
    rice_effort: c.rice.effort,
    ai_rice_signals: c.aiSignals as unknown as Json,
    ai_effort_size: c.aiEffortSize,
    po_overrides: c.poOverrides as unknown as Json,
    po_to_review: c.poToReview,
  };
}

const CORRECTABLE_SELECT =
  "rice_signals, ai_rice_signals, ai_effort_size, rice_effort, strategic_fit, strategic_fit_reason, po_overrides, po_to_review, rice_rationale, last_run_id, topics!inner(topic_feedbacks(feedbacks(id, author_name, author_email)))";

type CorrectableDbRow = {
  rice_signals: Json | null;
  ai_rice_signals: Json | null;
  ai_effort_size: EffortSize | null;
  rice_effort: number;
  strategic_fit: StrategicFit | null;
  strategic_fit_reason: string | null;
  po_overrides: Json;
  po_to_review: string[];
  rice_rationale: string;
  last_run_id: string | null;
  topics: { topic_feedbacks: { feedbacks: { id: string; author_name: string | null; author_email: string | null } | null }[] } | null;
};

/** The feedbacks behind an evolution, as read with CORRECTABLE_SELECT. */
function sourcesOf(row: CorrectableDbRow): { authorEmail: string | null; authorName: string | null; feedbackId: string }[] {
  return (row.topics?.topic_feedbacks ?? []).flatMap((l) => (l.feedbacks ? [{ authorEmail: l.feedbacks.author_email, authorName: l.feedbacks.author_name, feedbackId: l.feedbacks.id }] : []));
}

function fromDbRow(row: CorrectableDbRow): CorrectableRow {
  return {
    signals: isRiceSignals(row.rice_signals) ? row.rice_signals : null,
    aiSignals: isRiceSignals(row.ai_rice_signals) ? row.ai_rice_signals : null,
    aiEffortSize: row.ai_effort_size,
    effort: Number(row.rice_effort),
    aiStrategicFit: row.strategic_fit,
    overrides: row.po_overrides,
    toReview: row.po_to_review,
  };
}

/**
 * New sources for an existing evolution: the AI's new proposal, then the PO's
 * corrections on top (kept, cleared if the AI now agrees, or "à revoir").
 */
export async function refreshEvolution(id: string, proposal: EvolutionProposal, runId: string): Promise<void> {
  const ai = { signals: proposal.signals, effortSize: proposal.effortSize, companies: proposal.companies };
  const common = {
    riceRationale: proposal.riceRationale,
    summary: proposal.summary,
    groupingConfidence: proposal.groupingConfidence,
    groupingDifferences: proposal.groupingDifferences,
  };

  if (!isAdminConfigured()) {
    const evolution = memory().evolutions.find((e) => e.id === id);
    if (!evolution) return;
    const state = correctionState({ ...evolution, overrides: evolution.poOverrides, toReview: evolution.poToReview, effort: evolution.rice.effort });
    const { state: next, events } = state ? applyAnalysis(state, ai) : { state: { aiSignals: ai.signals, aiEffortSize: ai.effortSize, overrides: {}, toReview: [] }, events: [] };
    const c = correctedColumns(next, proposal.companies);
    Object.assign(evolution, { signals: c.signals, aiSignals: c.aiSignals, aiEffortSize: c.aiEffortSize, poOverrides: c.poOverrides, poToReview: c.poToReview });
    evolution.rice = { ...evolution.rice, ...c.rice };
    evolution.riceRationale = common.riceRationale || evolution.riceRationale;
    if (common.summary) evolution.summary = common.summary;
    evolution.groupingConfidence = common.groupingConfidence;
    evolution.groupingDifferences = common.groupingDifferences ?? evolution.groupingDifferences;
    evolution.updatedAt = new Date().toISOString();
    evolution.lastRunId = runId;
    await logCorrections(id, events, { aiSignals: c.aiSignals, aiEffortSize: c.aiEffortSize, aiRationale: evolution.riceRationale, runId });
    return;
  }

  const client = createAdminClient();
  const { data: current, error: readError } = await client.from("evolutions").select(CORRECTABLE_SELECT).eq("id", id).single();
  if (readError) throw new Error(readError.message);
  const row = current as unknown as CorrectableDbRow;
  const state = correctionState(fromDbRow(row));
  const { state: next, events } = state ? applyAnalysis(state, ai) : { state: { aiSignals: ai.signals, aiEffortSize: ai.effortSize, overrides: {}, toReview: [] }, events: [] };
  const c = correctedColumns(next, proposal.companies);
  const { error } = await client
    .from("evolutions")
    .update({
      ...toDbColumns(c),
      ...(common.riceRationale ? { rice_rationale: common.riceRationale } : {}),
      last_run_id: runId,
    })
    .eq("id", id);
  if (error) throw new Error(error.message);
  const { error: topicError } = await client
    .from("topics")
    .update({
      ...(common.summary ? { summary: common.summary } : {}),
      grouping_confidence: common.groupingConfidence,
      ...(common.groupingDifferences ? { grouping_differences: common.groupingDifferences } : {}),
      last_run_id: runId,
    })
    .eq("id", id);
  if (topicError) throw new Error(topicError.message);
  await logCorrections(id, events, {
    aiSignals: c.aiSignals,
    aiEffortSize: c.aiEffortSize,
    aiRationale: common.riceRationale || row.rice_rationale,
    runId,
    feedbackIds: sourcesOf(row).map((f) => f.feedbackId),
  });
}

/** Appends the events to rice_corrections (never fails the caller: the decision is already saved). */
async function logCorrections(
  evolutionId: string,
  events: (CorrectionEvent | { field: "reach"; action: CorrectionEvent["action"]; aiValue: string | null; previousValue: string | null; newValue: string | null })[],
  snapshot: { aiSignals: RiceSignals | null; aiEffortSize: string | null; aiRationale: string | null; runId: string | null; feedbackIds?: string[]; strategy?: string | null },
): Promise<void> {
  if (events.length === 0) return;
  const createdAt = new Date().toISOString();
  if (!isAdminConfigured()) {
    const store = memory();
    const feedbackIds = snapshot.feedbackIds ?? store.links.filter((l) => l.evolutionId === evolutionId).map((l) => l.feedbackId);
    store.corrections.push(...events.map((e) => ({ evolutionId, ...e, aiSignals: snapshot.aiSignals, aiEffortSize: snapshot.aiEffortSize, aiRationale: snapshot.aiRationale, strategy: snapshot.strategy ?? null, feedbackIds, runId: snapshot.runId, createdAt })));
    return;
  }
  try {
    const client = createAdminClient();
    const run = snapshot.runId ? (await client.from("analysis_runs").select("model, rules_version").eq("id", snapshot.runId).maybeSingle()).data : null;
    const { error } = await client.from("rice_corrections").insert(
      events.map((e) => ({
        evolution_id: evolutionId,
        field: e.field,
        action: e.action,
        ai_value: e.aiValue,
        previous_value: e.previousValue,
        new_value: e.newValue,
        ai_signals: snapshot.aiSignals as unknown as Json,
        ai_effort_size: snapshot.aiEffortSize,
        ai_rationale: snapshot.aiRationale,
        strategy: snapshot.strategy ?? null,
        feedback_ids: snapshot.feedbackIds ?? [],
        run_id: snapshot.runId,
        model: run?.model ?? null,
        rules_version: run?.rules_version ?? null,
      })),
    );
    if (error) throw new Error(error.message);
  } catch (error) {
    console.error("[evolutions] correction not logged", error instanceof Error ? error.message : error);
  }
}

/** For the tests and a later export: the memory log (Supabase: the rice_corrections table). */
export function memoryCorrections(): RiceCorrection[] {
  return memory().corrections;
}

export async function addSources(evolutionId: string, sources: { feedbackId: string; quote: string; clarity?: Clarity | null; signals?: RequestSignals | null }[], runId: string): Promise<number> {
  if (sources.length === 0) return 0;
  if (!isAdminConfigured()) {
    const store = memory();
    let added = 0;
    for (const s of sources) {
      if (store.links.some((l) => l.evolutionId === evolutionId && l.feedbackId === s.feedbackId)) continue;
      store.links.push({ evolutionId, feedbackId: s.feedbackId, quote: s.quote, clarity: s.clarity ?? null, signals: s.signals ?? null, runId, linkedAt: new Date().toISOString() });
      added++;
    }
    return added;
  }
  const { data, error } = await createAdminClient()
    .from("topic_feedbacks")
    .upsert(
      sources.map((s) => ({ topic_id: evolutionId, feedback_id: s.feedbackId, quote: s.quote, clarity: s.clarity ?? null, signals: (s.signals ?? null) as unknown as Json, run_id: runId })),
      { onConflict: "topic_id,feedback_id", ignoreDuplicates: true },
    )
    .select("feedback_id");
  if (error) throw new Error(error.message);
  return data.length;
}

/**
 * New requests on an existing evolution, from the grouping: its summary and
 * grouping fields follow, the RICE stays as estimated ("+N depuis
 * l'estimation" until the next "Estimer").
 */
export async function refreshEvolutionGrouping(
  id: string,
  update: { summary: string | null; groupingConfidence: GroupingConfidence; groupingDifferences: string | null },
  runId: string,
): Promise<void> {
  if (!isAdminConfigured()) {
    const evolution = memory().evolutions.find((e) => e.id === id);
    if (!evolution) return;
    if (update.summary) evolution.summary = update.summary;
    evolution.groupingConfidence = update.groupingConfidence;
    evolution.groupingDifferences = update.groupingDifferences ?? evolution.groupingDifferences;
    evolution.updatedAt = new Date().toISOString();
    return;
  }
  const { error } = await createAdminClient()
    .from("topics")
    .update({
      ...(update.summary ? { summary: update.summary } : {}),
      grouping_confidence: update.groupingConfidence,
      ...(update.groupingDifferences ? { grouping_differences: update.groupingDifferences } : {}),
      last_run_id: runId,
    })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

/** The RICE was just estimated, on this many requests. */
export async function markEstimated(id: string, requests: number): Promise<void> {
  const now = new Date().toISOString();
  if (!isAdminConfigured()) {
    const evolution = memory().evolutions.find((e) => e.id === id);
    if (evolution) Object.assign(evolution, { estimatedAt: now, estimatedRequests: requests });
    return;
  }
  const { error } = await createAdminClient().from("evolutions").update({ estimated_at: now, estimated_requests: requests }).eq("id", id);
  if (error) throw new Error(error.message);
}

/* ---------- Written by the product owner ---------- */

/** The reach set by hand; null = back to the number of requests. */
export async function updateReach(id: string, value: number | null): Promise<void> {
  if (!isAdminConfigured()) {
    const evolution = memory().evolutions.find((e) => e.id === id);
    if (!evolution) throw new Error("Évolution introuvable");
    const previous = evolution.rice.reach;
    evolution.rice.reach = value;
    evolution.poEditedFields = value === null ? evolution.poEditedFields.filter((f) => f !== "reach") : [...new Set([...evolution.poEditedFields, "reach" as const])];
    evolution.updatedAt = new Date().toISOString();
    await logCorrections(id, [reachEvent(previous, value)], { aiSignals: evolution.aiSignals, aiEffortSize: evolution.aiEffortSize, aiRationale: evolution.riceRationale, runId: evolution.lastRunId });
    return;
  }
  const client = createAdminClient();
  const { data: current, error: readError } = await client.from("evolutions").select(`po_edited_fields, rice_reach, ${CORRECTABLE_SELECT}`).eq("id", id).single();
  if (readError) throw new Error(readError.message);
  const row = current as unknown as CorrectableDbRow & { po_edited_fields: string[]; rice_reach: number | null };
  const edited = new Set(row.po_edited_fields.filter((f) => f !== "reach"));
  if (value !== null) edited.add("reach");
  const { error } = await client.from("evolutions").update({ rice_reach: value, po_edited_fields: [...edited] }).eq("id", id);
  if (error) throw new Error(error.message);
  await logCorrections(id, [reachEvent(row.rice_reach, value)], {
    aiSignals: isRiceSignals(row.ai_rice_signals) ? row.ai_rice_signals : null,
    aiEffortSize: row.ai_effort_size,
    aiRationale: row.rice_rationale,
    runId: row.last_run_id,
    feedbackIds: sourcesOf(row).map((f) => f.feedbackId),
  });
}

function reachEvent(previous: number | null, value: number | null) {
  return { field: "reach" as const, action: value === null ? ("revert" as const) : ("edit" as const), aiValue: null, previousValue: previous === null ? null : String(previous), newValue: value === null ? null : String(value) };
}

/**
 * The PO corrects a signal or the effort (value null = back to the AI), or
 * answers a "à revoir" flag. Impact and confidence are recomputed from the
 * signals in force. Returns false if the evolution has no signals.
 */
export async function correctEvolution(
  id: string,
  change: { type: "edit"; field: CorrectableField; value: string | null } | { type: "review"; field: CorrectableField; choice: "keep" | "accept_ai" },
): Promise<boolean> {
  const decide = (state: CorrectionState) => (change.type === "edit" ? applyPoEdit(state, change.field, change.value) : resolveReview(state, change.field, change.choice));
  // An alignment decision is kept with the strategy it was judged against (for a later fine-tuning).
  const strategy = change.field === "alignment" ? (await getStrategy()).strategy : null;

  if (!isAdminConfigured()) {
    const store = memory();
    const evolution = store.evolutions.find((e) => e.id === id);
    if (!evolution) throw new Error("Évolution introuvable");
    const feedbacks = memoryFeedbacks();
    const sources = store.links.filter((l) => l.evolutionId === id).flatMap((l) => {
      const f = feedbacks.find((x) => x.id === l.feedbackId);
      return f ? [{ authorEmail: f.authorEmail, authorName: f.authorName, feedbackId: f.id }] : [];
    });
    const state = correctionState({ ...evolution, overrides: evolution.poOverrides, toReview: evolution.poToReview, effort: evolution.rice.effort }, countCompanies(sources));
    if (!state) return false;
    const { state: next, event } = decide(state);
    const c = correctedColumns(next, countCompanies(sources));
    Object.assign(evolution, { signals: c.signals, aiSignals: c.aiSignals, aiEffortSize: c.aiEffortSize, poOverrides: c.poOverrides, poToReview: c.poToReview });
    evolution.rice = { ...evolution.rice, ...c.rice };
    evolution.updatedAt = new Date().toISOString();
    evolution.strategicFit = inForce(next).alignment;
    if (event) {
      const aiRationale = change.field === "alignment" ? evolution.strategicFitReason : evolution.riceRationale;
      await logCorrections(id, [event], { aiSignals: c.aiSignals, aiEffortSize: c.aiEffortSize, aiRationale, runId: evolution.lastRunId, strategy });
    }
    return true;
  }

  const client = createAdminClient();
  const { data: current, error: readError } = await client.from("evolutions").select(CORRECTABLE_SELECT).eq("id", id).single();
  if (readError) throw new Error(readError.message);
  const row = current as unknown as CorrectableDbRow;
  const sources = sourcesOf(row);
  const state = correctionState(fromDbRow(row), countCompanies(sources));
  if (!state) return false;
  const { state: next, event } = decide(state);
  const c = correctedColumns(next, countCompanies(sources));
  const { error } = await client.from("evolutions").update(toDbColumns(c)).eq("id", id);
  if (error) throw new Error(error.message);
  if (event) {
    const aiRationale = change.field === "alignment" ? row.strategic_fit_reason : row.rice_rationale;
    await logCorrections(id, [event], { aiSignals: c.aiSignals, aiEffortSize: c.aiEffortSize, aiRationale, runId: row.last_run_id, feedbackIds: sources.map((s) => s.feedbackId), strategy });
  }
  return true;
}

/** Title, description and summary edited by the product owner. */
export async function updateEvolutionText(id: string, text: { title: string; problem: string; summary: string }): Promise<void> {
  if (!isAdminConfigured()) {
    const evolution = memory().evolutions.find((e) => e.id === id);
    if (!evolution) throw new Error("Évolution introuvable");
    Object.assign(evolution, text, { updatedAt: new Date().toISOString() });
    return;
  }
  // Title, description and summary belong to the topic.
  const { error } = await createAdminClient().from("topics").update(text).eq("id", id);
  if (error) throw new Error(error.message);
}

export async function updateStatus(id: string, status: EvolutionStatus): Promise<void> {
  if (!isAdminConfigured()) {
    const evolution = memory().evolutions.find((e) => e.id === id);
    if (!evolution) throw new Error("Évolution introuvable");
    evolution.status = status;
    evolution.updatedAt = new Date().toISOString();
    return;
  }
  const { error } = await createAdminClient().from("evolutions").update({ status }).eq("id", id);
  if (error) throw new Error(error.message);
}

/**
 * Set by the alignment step of the analysis. A PO correction of the alignment
 * follows the usual rule: kept, cleared if the AI now agrees, or "à revoir".
 */
export async function setStrategicFits(fits: { id: string; fit: StrategicFit | null; reason: string | null }[], version: string | null, strategy: string | null = null): Promise<void> {
  if (fits.length === 0) return;
  if (!isAdminConfigured()) {
    for (const { id, fit, reason } of fits) {
      const evolution = memory().evolutions.find((e) => e.id === id);
      if (!evolution) continue;
      const { state, events } = applyAlignment({ overrides: evolution.poOverrides, toReview: evolution.poToReview }, fit);
      Object.assign(evolution, { aiStrategicFit: fit, strategicFit: alignmentInForce(state.overrides, fit), strategicFitReason: reason, strategyVersion: version, poOverrides: state.overrides, poToReview: state.toReview });
      await logCorrections(id, events, { aiSignals: evolution.aiSignals, aiEffortSize: evolution.aiEffortSize, aiRationale: reason, runId: null, strategy });
    }
    return;
  }
  const client = createAdminClient();
  const { data: rows, error: readError } = await client.from("evolutions").select("id, po_overrides, po_to_review").in("id", fits.map((f) => f.id));
  if (readError) throw new Error(readError.message);
  const current = new Map((rows ?? []).map((r) => [r.id, { overrides: parseOverrides(r.po_overrides), toReview: parseFields(r.po_to_review) }]));
  // A handful of rows at a time: one update per evolution is fine.
  const results = await Promise.all(
    fits.map(async ({ id, fit, reason }) => {
      const corrections = current.get(id) ?? { overrides: {}, toReview: [] };
      const { state, events } = applyAlignment(corrections, fit);
      const result = await client
        .from("evolutions")
        .update({ strategic_fit: fit, strategic_fit_reason: reason, strategy_version: version, ...(events.length || state.toReview !== corrections.toReview ? { po_overrides: state.overrides as unknown as Json, po_to_review: state.toReview } : {}) })
        .eq("id", id);
      if (!result.error) await logCorrections(id, events, { aiSignals: null, aiEffortSize: null, aiRationale: reason, runId: null, strategy });
      return result;
    }),
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) throw new Error(failed.error.message);
}

/* ---------- Analysis runs ---------- */

function toRun(row: {
  id: string; trigger: string; status: string; started_at: string; finished_at: string | null; model: string | null;
  feedbacks_processed: number; evolutions_created: number; evolutions_updated: number; input_tokens: number; output_tokens: number; error: string | null;
  rules_version: string | null;
}): AnalysisRun {
  return {
    id: row.id,
    trigger: row.trigger as AnalysisRun["trigger"],
    status: row.status as AnalysisRun["status"],
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    model: row.model,
    feedbacksProcessed: row.feedbacks_processed,
    evolutionsCreated: row.evolutions_created,
    evolutionsUpdated: row.evolutions_updated,
    inputTokens: row.input_tokens,
    outputTokens: row.output_tokens,
    error: row.error,
    rulesVersion: row.rules_version,
  };
}

export async function createRun(trigger: AnalysisRun["trigger"], model: string, rulesVersion: string): Promise<string> {
  if (!isAdminConfigured()) {
    const id = crypto.randomUUID();
    memory().runs.push({
      id, trigger, status: "running", startedAt: new Date().toISOString(), finishedAt: null, model, rulesVersion,
      feedbacksProcessed: 0, evolutionsCreated: 0, evolutionsUpdated: 0, inputTokens: 0, outputTokens: 0, error: null,
    });
    return id;
  }
  const { data, error } = await createAdminClient().from("analysis_runs").insert({ trigger, model, rules_version: rulesVersion }).select("id").single();
  if (error) throw new Error(error.message);
  return data.id;
}

export type RunResult = Pick<AnalysisRun, "status" | "feedbacksProcessed" | "evolutionsCreated" | "evolutionsUpdated" | "inputTokens" | "outputTokens" | "error">;

export async function finishRun(id: string, result: RunResult): Promise<void> {
  const finishedAt = new Date().toISOString();
  if (!isAdminConfigured()) {
    const run = memory().runs.find((r) => r.id === id);
    if (run) Object.assign(run, result, { finishedAt });
    return;
  }
  const { error } = await createAdminClient()
    .from("analysis_runs")
    .update({
      status: result.status,
      finished_at: finishedAt,
      feedbacks_processed: result.feedbacksProcessed,
      evolutions_created: result.evolutionsCreated,
      evolutions_updated: result.evolutionsUpdated,
      input_tokens: result.inputTokens,
      output_tokens: result.outputTokens,
      error: result.error,
    })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

/** The latest run, finished or not. */
/** The last run of these kinds: the groupings of new requests by default, or the estimations. */
export async function getLatestRun(triggers: AnalysisRun["trigger"][] = ["manual", "cron"]): Promise<AnalysisRun | null> {
  if (!isAdminConfigured()) return [...memory().runs].filter((r) => triggers.includes(r.trigger)).sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0] ?? null;
  const { data, error } = await createAdminClient()
    .from("analysis_runs")
    .select("*")
    .in("trigger", triggers)
    .order("started_at", { ascending: false })
    .limit(1);
  if (error) throw new Error(error.message);
  return data[0] ? toRun(data[0]) : null;
}

/* ---------- Split and merge, by the product owner ---------- */

/** What an evolution was at the moment of a split or a merge (grouping_corrections). */
export interface GroupingSnapshot {
  id: string;
  title: string;
  problem: string;
  summary: string;
  kind: EvolutionKind;
  moduleId: string | null;
  featureId: string | null;
  feedbackIds: string[];
  groupingConfidence: GroupingConfidence | null;
  groupingDifferences: string | null;
  /** The last analysis of these requests: its model(s) and date. */
  model: string | null;
  analyzedAt: string | null;
}

export interface GroupingCorrection {
  action: "split" | "merge";
  before: GroupingSnapshot[];
  after: GroupingSnapshot[];
  recomputed: boolean;
  createdAt: string;
}

/** Only evolutions still to study: an accepted one already has its user stories. */
export class RegroupError extends Error {}

function snapshotOf(e: Evolution, feedbackIds: string[] = e.sources.map((s) => s.feedbackId)): GroupingSnapshot {
  return {
    id: e.id,
    title: e.title,
    problem: e.problem,
    summary: e.summary,
    kind: e.kind,
    moduleId: e.moduleId,
    featureId: e.featureId,
    feedbackIds,
    groupingConfidence: e.groupingConfidence,
    groupingDifferences: e.groupingDifferences,
    model: e.riceSource?.model ?? null,
    analyzedAt: e.riceSource?.at ?? null,
  };
}

async function logGrouping(correction: Omit<GroupingCorrection, "createdAt">): Promise<void> {
  if (!isAdminConfigured()) {
    memory().groupings.push({ ...correction, createdAt: new Date().toISOString() });
    return;
  }
  // Never fails the caller: the regrouping is already saved.
  const { error } = await createAdminClient()
    .from("grouping_corrections")
    .insert({ action: correction.action, before: correction.before as unknown as Json, after: correction.after as unknown as Json, recomputed: correction.recomputed });
  if (error) console.error("[evolutions] grouping correction not logged", error.message);
}

/** For the tests and a later export: the memory log (Supabase: the grouping_corrections table). */
export function memoryGroupings(): GroupingCorrection[] {
  return memory().groupings;
}

async function findEvolution(id: string): Promise<Evolution> {
  const evolution = (await listEvolutions()).find((e) => e.id === id);
  if (!evolution) throw new RegroupError("Évolution introuvable.");
  if (evolution.status !== "to_review") throw new RegroupError("Seules les évolutions à étudier peuvent être scindées ou fusionnées.");
  return evolution;
}

/**
 * Moves some requests of an evolution to a new one, with its own title and
 * description. Everything else is copied (RICE, signals, PO corrections,
 * module, alignment…) until the RICE is computed again. Returns the new id.
 */
export async function splitEvolution(
  id: string,
  draft: { title: string; problem: string },
  feedbackIds: string[],
  recomputed: boolean,
  /** The original's title and description, edited in the same window. */
  original: { title: string; problem: string } | null = null,
): Promise<string> {
  const before = await findEvolution(id);
  const own = new Set(before.sources.map((s) => s.feedbackId));
  const moved = [...new Set(feedbackIds)].filter((f) => own.has(f));
  if (moved.length === 0) throw new RegroupError("Déplacez au moins une demande vers la nouvelle évolution.");
  if (moved.length === own.size) throw new RegroupError("L'évolution d'origine doit garder au moins une demande.");
  const now = new Date().toISOString();
  let newId: string;

  if (!isAdminConfigured()) {
    const store = memory();
    const stored = store.evolutions.find((e) => e.id === id)!;
    newId = crypto.randomUUID();
    store.evolutions.push({
      ...structuredClone(stored),
      id: newId,
      title: draft.title,
      problem: draft.problem,
      // The summary described the whole group: the new one starts without.
      summary: "",
      createdAt: now,
      updatedAt: now,
    });
    for (const link of store.links) if (link.evolutionId === id && moved.includes(link.feedbackId)) link.evolutionId = newId;
    Object.assign(stored, original ?? {}, { updatedAt: now });
  } else {
    const client = createAdminClient();
    const [{ data: topicRow, error: topicReadError }, { data: row, error: readError }] = await Promise.all([
      client.from("topics").select("*").eq("id", id).single(),
      client.from("evolutions").select("*").eq("id", id).single(),
    ]);
    if (topicReadError || readError) throw new Error((topicReadError ?? readError)!.message);
    const without = <T extends object>(r: T, columns: string[]): T => {
      const copy = { ...r } as Record<string, unknown>;
      for (const column of columns) delete copy[column];
      return copy as T;
    };
    // The summary described the whole group: the new one starts without.
    const { data: created, error: insertError } = await client
      .from("topics")
      .insert({ ...without(topicRow, ["id", "created_at", "updated_at"]), title: draft.title, problem: draft.problem, summary: "" })
      .select("id")
      .single();
    if (insertError) throw new Error(insertError.message);
    newId = created.id;
    const { error: evolutionError } = await client.from("evolutions").insert({ ...without(row, ["created_at", "updated_at"]), id: newId });
    const { error: moveError } = evolutionError ? { error: evolutionError } : await client.from("topic_feedbacks").update({ topic_id: newId }).eq("topic_id", id).in("feedback_id", moved);
    if (moveError) {
      // Nothing moved: don't leave an empty copy behind (its evolution goes with it).
      await client.from("topics").delete().eq("id", newId);
      throw new Error(moveError.message);
    }
    if (original) {
      const { error } = await client.from("topics").update(original).eq("id", id);
      if (error) throw new Error(error.message);
    }
  }

  const kept = [...own].filter((f) => !moved.includes(f));
  await logGrouping({
    action: "split",
    before: [snapshotOf(before)],
    after: [{ ...snapshotOf(before, kept), ...(original ?? {}) }, { ...snapshotOf(before, moved), id: newId, title: draft.title, problem: draft.problem, summary: "" }],
    recomputed,
  });
  return newId;
}

/**
 * Merges the second evolution into the first: its requests (and the log of
 * its RICE corrections) go to the first one, then it is deleted. The first
 * keeps its RICE and PO corrections until the RICE is computed again.
 */
export async function mergeEvolutions(keepId: string, removeId: string, text: { title: string; problem: string; summary: string }, recomputed: boolean): Promise<void> {
  if (keepId === removeId) throw new RegroupError("Choisissez deux évolutions différentes.");
  const keep = await findEvolution(keepId);
  const remove = await findEvolution(removeId);
  const now = new Date().toISOString();

  if (!isAdminConfigured()) {
    const store = memory();
    const kept = new Set(store.links.filter((l) => l.evolutionId === keepId).map((l) => l.feedbackId));
    for (const link of store.links) if (link.evolutionId === removeId && !kept.has(link.feedbackId)) link.evolutionId = keepId;
    store.links = store.links.filter((l) => l.evolutionId !== removeId);
    for (const c of store.corrections) if (c.evolutionId === removeId) c.evolutionId = keepId;
    store.evolutions = store.evolutions.filter((e) => e.id !== removeId);
    Object.assign(store.evolutions.find((e) => e.id === keepId)!, { ...text, updatedAt: now });
  } else {
    const client = createAdminClient();
    const { data: links, error: readError } = await client.from("topic_feedbacks").select("feedback_id, quote, clarity, signals, run_id").eq("topic_id", removeId);
    if (readError) throw new Error(readError.message);
    // Copy first, delete after: a failure in between leaves the requests in both, never in none.
    if (links.length) {
      const { error } = await client
        .from("topic_feedbacks")
        .upsert(links.map((l) => ({ ...l, topic_id: keepId })), { onConflict: "topic_id,feedback_id", ignoreDuplicates: true });
      if (error) throw new Error(error.message);
    }
    // The PO's past corrections are fine-tuning data: kept, on the merged evolution.
    const { error: logError } = await client.from("rice_corrections").update({ evolution_id: keepId }).eq("evolution_id", removeId);
    if (logError) throw new Error(logError.message);
    // The topic goes, its evolution and its links with it (cascade).
    const { error: deleteError } = await client.from("topics").delete().eq("id", removeId);
    if (deleteError) throw new Error(deleteError.message);
    const { error: updateError } = await client.from("topics").update(text).eq("id", keepId);
    if (updateError) throw new Error(updateError.message);
  }

  const feedbackIds = [...new Set([...keep.sources, ...remove.sources].map((s) => s.feedbackId))];
  await logGrouping({ action: "merge", before: [snapshotOf(keep), snapshotOf(remove)], after: [{ ...snapshotOf(keep, feedbackIds), ...text }], recomputed });
}

/** The signals the RICE call gave again to each request of an evolution. */
export async function setSourceSignals(evolutionId: string, sources: { feedbackId: string; clarity: Clarity | null; signals: RequestSignals | null }[], runId: string): Promise<void> {
  if (!isAdminConfigured()) {
    for (const s of sources) {
      const link = memory().links.find((l) => l.evolutionId === evolutionId && l.feedbackId === s.feedbackId);
      if (link) Object.assign(link, { clarity: s.clarity, signals: s.signals, runId });
    }
    return;
  }
  const client = createAdminClient();
  const results = await Promise.all(
    sources.map((s) =>
      client
        .from("topic_feedbacks")
        .update({ clarity: s.clarity, signals: s.signals as unknown as Json, run_id: runId })
        .eq("topic_id", evolutionId)
        .eq("feedback_id", s.feedbackId),
    ),
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) throw new Error(failed.error.message);
}
