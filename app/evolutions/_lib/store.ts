import "server-only";
import { memoryFeedbacks } from "@/app/issues/_lib/store";
import { createAdminClient, isAdminConfigured } from "@/lib/supabase/admin";
import { computeStats } from "./rice";
import { countCompanies, isRiceSignals, type RiceSignals } from "./rice-signals";
import type { Json } from "@/lib/supabase/database.types";
import type { AnalysisRun, Evolution, EvolutionKind, EvolutionSource, EvolutionStatus, Rice, RiceField, StrategicFit } from "./types";

/*
 * Storage for evolutions and analysis runs: Supabase when configured,
 * otherwise in memory (demo mode, lost when the dev server restarts).
 */

type StoredEvolution = Omit<Evolution, "sources" | "stats" | "premiumRequests" | "criticity" | "companies"> & { lastRunId: string | null };
interface StoredLink {
  evolutionId: string;
  feedbackId: string;
  quote: string;
  runId: string | null;
}
interface MemoryStore {
  evolutions: StoredEvolution[];
  links: StoredLink[];
  runs: AnalysisRun[];
}

const globalStore = globalThis as unknown as { __evolutionStore?: MemoryStore };
function memory(): MemoryStore {
  globalStore.__evolutionStore ??= { evolutions: [], links: [], runs: [] };
  return globalStore.__evolutionStore;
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
  riceRationale: string;
}

/* ---------- Read ---------- */

const EVOLUTION_SELECT =
  "id, title, problem, summary, kind, module_id, feature_id, status, rice_reach, rice_impact, rice_confidence, rice_effort, rice_rationale, rice_signals, po_edited_fields, strategic_fit, strategic_fit_reason, strategy_version, created_at, updated_at, evolution_feedbacks(quote, feedbacks(id, source, author_name, author_email, subject, body, rating, received_at, source_url))";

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
            ? [{ feedbackId: f.id, quote: l.quote, source: f.source, authorName: f.authorName, authorEmail: f.authorEmail, subject: f.subject, body: f.body, rating: f.rating, receivedAt: f.receivedAt, sourceUrl: f.sourceUrl }]
            : [];
        });
      return { ...evolution, sources, stats: computeStats(sources), premiumRequests: 0, criticity: null, companies: countCompanies(sources) };
    });
  }

  const { data, error } = await createAdminClient().from("evolutions").select(EVOLUTION_SELECT);
  if (error) throw new Error(`Impossible de charger les évolutions : ${error.message}`);
  return data.map((row) => {
    const sources: EvolutionSource[] = row.evolution_feedbacks.flatMap((link) =>
      link.feedbacks
        ? [
            {
              feedbackId: link.feedbacks.id,
              quote: link.quote,
              source: link.feedbacks.source,
              authorName: link.feedbacks.author_name,
              authorEmail: link.feedbacks.author_email,
              subject: link.feedbacks.subject,
              body: link.feedbacks.body,
              rating: link.feedbacks.rating,
              receivedAt: link.feedbacks.received_at,
              sourceUrl: link.feedbacks.source_url,
            },
          ]
        : [],
    );
    return {
      id: row.id,
      title: row.title,
      problem: row.problem,
      summary: row.summary,
      kind: row.kind,
      moduleId: row.module_id,
      featureId: row.feature_id,
      status: row.status,
      rice: {
        reach: row.rice_reach,
        impact: Number(row.rice_impact),
        confidence: Number(row.rice_confidence),
        effort: Number(row.rice_effort),
      },
      riceRationale: row.rice_rationale,
      signals: isRiceSignals(row.rice_signals) ? row.rice_signals : null,
      poEditedFields: row.po_edited_fields as RiceField[],
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      strategicFit: row.strategic_fit,
      strategicFitReason: row.strategic_fit_reason,
      strategyVersion: row.strategy_version,
      sources,
      stats: computeStats(sources),
      premiumRequests: 0,
      criticity: null,
      companies: countCompanies(sources),
    };
  });
}

/* ---------- Written by the analysis ---------- */

export async function createEvolution(input: NewEvolution, runId: string): Promise<string> {
  if (!isAdminConfigured()) {
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    memory().evolutions.push({
      id,
      ...input,
      rice: { reach: null, ...input.rice },
      status: "to_review",
      poEditedFields: [],
      strategicFit: null,
      strategicFitReason: null,
      strategyVersion: null,
      createdAt: now,
      updatedAt: now,
      lastRunId: runId,
    });
    return id;
  }
  const { data, error } = await createAdminClient()
    .from("evolutions")
    .insert({
      title: input.title,
      problem: input.problem,
      summary: input.summary,
      kind: input.kind,
      module_id: input.moduleId,
      feature_id: input.featureId,
      rice_impact: input.rice.impact,
      rice_confidence: input.rice.confidence,
      rice_effort: input.rice.effort,
      rice_rationale: input.riceRationale,
      rice_signals: input.signals as unknown as Json,
      last_run_id: runId,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return data.id;
}

/**
 * New sources for an existing evolution: refresh the agent's RICE proposal,
 * except the fields the product owner has set.
 */
export async function refreshEvolution(
  id: string,
  proposal: { rice: Omit<Rice, "reach">; signals: RiceSignals; riceRationale: string; summary: string | null },
  runId: string,
): Promise<void> {
  if (!isAdminConfigured()) {
    const evolution = memory().evolutions.find((e) => e.id === id);
    if (!evolution) return;
    for (const field of ["impact", "confidence", "effort"] as const) {
      if (!evolution.poEditedFields.includes(field)) evolution.rice[field] = proposal.rice[field];
    }
    evolution.riceRationale = proposal.riceRationale || evolution.riceRationale;
    evolution.signals = proposal.signals;
    if (proposal.summary) evolution.summary = proposal.summary;
    evolution.updatedAt = new Date().toISOString();
    evolution.lastRunId = runId;
    return;
  }
  const client = createAdminClient();
  const { data: current, error: readError } = await client.from("evolutions").select("po_edited_fields").eq("id", id).single();
  if (readError) throw new Error(readError.message);
  const edited = new Set(current.po_edited_fields);
  const { error } = await client
    .from("evolutions")
    .update({
      ...(edited.has("impact") ? {} : { rice_impact: proposal.rice.impact }),
      ...(edited.has("confidence") ? {} : { rice_confidence: proposal.rice.confidence }),
      ...(edited.has("effort") ? {} : { rice_effort: proposal.rice.effort }),
      ...(proposal.riceRationale ? { rice_rationale: proposal.riceRationale } : {}),
      rice_signals: proposal.signals as unknown as Json,
      ...(proposal.summary ? { summary: proposal.summary } : {}),
      last_run_id: runId,
    })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export async function addSources(evolutionId: string, sources: { feedbackId: string; quote: string }[], runId: string): Promise<number> {
  if (sources.length === 0) return 0;
  if (!isAdminConfigured()) {
    const store = memory();
    let added = 0;
    for (const s of sources) {
      if (store.links.some((l) => l.evolutionId === evolutionId && l.feedbackId === s.feedbackId)) continue;
      store.links.push({ evolutionId, feedbackId: s.feedbackId, quote: s.quote, runId });
      added++;
    }
    return added;
  }
  const { data, error } = await createAdminClient()
    .from("evolution_feedbacks")
    .upsert(
      sources.map((s) => ({ evolution_id: evolutionId, feedback_id: s.feedbackId, quote: s.quote, run_id: runId })),
      { onConflict: "evolution_id,feedback_id", ignoreDuplicates: true },
    )
    .select("feedback_id");
  if (error) throw new Error(error.message);
  return data.length;
}

/* ---------- Written by the product owner ---------- */

/** value null on reach = back to the number of requests. */
export async function updateRiceField(id: string, field: RiceField, value: number | null): Promise<void> {
  if (!isAdminConfigured()) {
    const evolution = memory().evolutions.find((e) => e.id === id);
    if (!evolution) throw new Error("Évolution introuvable");
    if (field === "reach") evolution.rice.reach = value;
    else if (value !== null) evolution.rice[field] = value;
    evolution.poEditedFields = [...new Set([...evolution.poEditedFields.filter((f) => f !== field), ...(value === null ? [] : [field])])];
    evolution.updatedAt = new Date().toISOString();
    return;
  }
  const client = createAdminClient();
  const { data: current, error: readError } = await client.from("evolutions").select("po_edited_fields").eq("id", id).single();
  if (readError) throw new Error(readError.message);
  const edited = new Set(current.po_edited_fields.filter((f) => f !== field));
  if (value !== null) edited.add(field);
  const po_edited_fields = [...edited];
  const patch =
    field === "reach"
      ? { rice_reach: value, po_edited_fields }
      : value === null
        ? { po_edited_fields }
        : field === "impact"
          ? { rice_impact: value, po_edited_fields }
          : field === "confidence"
            ? { rice_confidence: value, po_edited_fields }
            : { rice_effort: value, po_edited_fields };
  const { error } = await client.from("evolutions").update(patch).eq("id", id);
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

/** Set by the alignment step of the analysis. */
export async function setStrategicFits(fits: { id: string; fit: StrategicFit | null; reason: string | null }[], version: string | null): Promise<void> {
  if (fits.length === 0) return;
  if (!isAdminConfigured()) {
    for (const { id, fit, reason } of fits) {
      const evolution = memory().evolutions.find((e) => e.id === id);
      if (evolution) Object.assign(evolution, { strategicFit: fit, strategicFitReason: reason, strategyVersion: version });
    }
    return;
  }
  const client = createAdminClient();
  // A handful of rows at a time: one update per evolution is fine.
  const results = await Promise.all(
    fits.map(({ id, fit, reason }) => client.from("evolutions").update({ strategic_fit: fit, strategic_fit_reason: reason, strategy_version: version }).eq("id", id)),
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
export async function getLatestRun(): Promise<AnalysisRun | null> {
  if (!isAdminConfigured()) return [...memory().runs].sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0] ?? null;
  const { data, error } = await createAdminClient()
    .from("analysis_runs")
    .select("*")
    .order("started_at", { ascending: false })
    .limit(1);
  if (error) throw new Error(error.message);
  return data[0] ? toRun(data[0]) : null;
}
