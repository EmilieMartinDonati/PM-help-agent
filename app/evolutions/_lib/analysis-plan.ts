import type { Module } from "@/app/configuration/_lib/types";
import type { AnalysisEvolution } from "./analysis-schema";
import { effortFromSize } from "./rice";
import { confidenceFromSignals, impactFromSignals, type RiceSignals } from "./rice-signals";
import type { NewEvolution } from "./store";
import type { EvolutionKind, Rice } from "./types";

export interface PlanSource {
  feedbackId: string;
  quote: string;
}

export interface AnalysisPlan {
  creates: { evolution: NewEvolution; sources: PlanSource[] }[];
  updates: { id: string; proposal: { rice: Omit<Rice, "reach">; signals: RiceSignals; riceRationale: string; summary: string | null }; sources: PlanSource[] }[];
  /** Pending requests the model attached to nothing: marked analyzed anyway, so they don't loop. */
  unassigned: string[];
}

const KINDS: EvolutionKind[] = ["new_feature", "improvement", "already_exists"];

/**
 * Turns the model's answer into what we write. Pure: checks every id (pending
 * feedbacks, existing evolutions, catalog), snaps RICE values to the scales,
 * and drops evolutions without a valid source.
 */
export function planAnalysis(
  evolutions: AnalysisEvolution[],
  context: {
    pendingIds: string[];
    existingIds: string[];
    modules: Module[];
    bodies: Record<string, string>;
    /** Company of each pending feedback (rice-signals companyKey), for the confidence. */
    companyOf?: Record<string, string>;
    /** Companies already behind each existing evolution. */
    existingCompanies?: Record<string, string[]>;
  },
): AnalysisPlan {
  const pending = new Set(context.pendingIds);
  const existing = new Set(context.existingIds);
  const assigned = new Set<string>();
  const plan: AnalysisPlan = { creates: [], updates: [], unassigned: [] };
  // Two answers for the same existing evolution, or the same new title: merge them.
  const updatesById = new Map<string, AnalysisPlan["updates"][number]>();
  const createsByTitle = new Map<string, AnalysisPlan["creates"][number]>();

  for (const item of evolutions) {
    const seen = new Set<string>();
    const sources = item.sources
      .filter((s) => pending.has(s.feedbackId) && !seen.has(s.feedbackId) && seen.add(s.feedbackId))
      .map((s) => ({ feedbackId: s.feedbackId, quote: cleanQuote(s.quote, context.bodies[s.feedbackId]) }));
    if (sources.length === 0) continue;
    sources.forEach((s) => assigned.add(s.feedbackId));

    // Impact and confidence come from the signals, computed here, never from the model.
    const signals: RiceSignals = { blocking: item.blocking, frequency: item.frequency, breadth: item.breadth, clarity: item.clarity, agreement: item.agreement };
    const existingId = item.existingEvolutionId && existing.has(item.existingEvolutionId) ? item.existingEvolutionId : null;
    const companies = new Set([
      ...(existingId ? (context.existingCompanies?.[existingId] ?? []) : []),
      ...sources.map((s) => context.companyOf?.[s.feedbackId] ?? `feedback:${s.feedbackId}`),
    ]).size;
    const rice = {
      impact: impactFromSignals(signals),
      confidence: confidenceFromSignals(signals, companies),
      effort: effortFromSize(item.effortSize),
    };

    if (item.existingEvolutionId && existing.has(item.existingEvolutionId)) {
      const current = updatesById.get(item.existingEvolutionId);
      if (current) current.sources.push(...sources.filter((s) => !current.sources.some((c) => c.feedbackId === s.feedbackId)));
      else {
        const update = { id: item.existingEvolutionId, proposal: { rice, signals, riceRationale: item.rationale.trim(), summary: item.summary.trim() || null }, sources };
        updatesById.set(item.existingEvolutionId, update);
        plan.updates.push(update);
      }
      continue;
    }

    const title = item.title.trim().slice(0, 120);
    if (!title) continue;
    const key = title.toLowerCase();
    const sameTitle = createsByTitle.get(key);
    if (sameTitle) {
      sameTitle.sources.push(...sources.filter((s) => !sameTitle.sources.some((c) => c.feedbackId === s.feedbackId)));
      continue;
    }

    const featureModule = context.modules.find((m) => m.features.some((f) => f.id === item.featureId));
    const target = featureModule ?? context.modules.find((m) => m.id === item.moduleId) ?? null;
    const featureId = featureModule ? item.featureId : null;
    const kind = KINDS.includes(item.kind) ? item.kind : "new_feature";

    const create = {
      evolution: {
        title,
        problem: item.problem.trim(),
        summary: item.summary.trim(),
        // "Improvement" or "already exists" without a known feature is a new need.
        kind: kind !== "new_feature" && !featureId ? "new_feature" : kind,
        moduleId: target?.id ?? null,
        featureId,
        rice,
        signals,
        riceRationale: item.rationale.trim(),
      } satisfies NewEvolution,
      sources,
    };
    createsByTitle.set(key, create);
    plan.creates.push(create);
  }

  plan.unassigned = context.pendingIds.filter((id) => !assigned.has(id));
  return plan;
}

/** The model is asked for a verbatim excerpt; fall back to the start of the message if it made one up. */
function cleanQuote(quote: string, body: string | undefined): string {
  const q = quote.trim().replace(/^["«\s]+|["»\s]+$/g, "");
  if (!body) return q.slice(0, 300);
  const normalize = (t: string) => t.toLowerCase().replace(/\s+/g, " ");
  if (q && normalize(body).includes(normalize(q))) return q.slice(0, 300);
  return body.replace(/\s+/g, " ").trim().slice(0, 200);
}
