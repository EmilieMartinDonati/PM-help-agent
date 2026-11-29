import type { Module } from "@/app/configuration/_lib/types";
import { IMPACT_OF_LEVEL, type AnalysisEvolution, type GroupingConfidence } from "./analysis-schema";
import { effortFromSize } from "./rice";
import { clarityOf, combineRequestSignals, confidenceFromSignals, impactFromSignals, legacySignals, type Clarity, type RequestSignals, type RiceSignals } from "./rice-signals";
import type { EffortSize } from "./corrections";
import type { NewEvolution } from "./store";
import type { EvolutionKind, Rice } from "./types";

export interface PlanSource {
  feedbackId: string;
  quote: string;
  /** Clarity of this request, judged alone by the RICE call. null = not given. */
  clarity: Clarity | null;
  /** Severity, workaround cost, frequency, audience, business stakes of this request. null = not given. */
  signals: RequestSignals | null;
}

/** What an analysis proposes for an existing evolution that receives new requests. */
export interface EvolutionProposal {
  rice: Omit<Rice, "reach">;
  /** The AI's signals and effort size; the store applies the PO's corrections on top. */
  signals: RiceSignals;
  effortSize: EffortSize;
  /** Distinct companies with the new sources, for the confidence once corrections are applied. */
  companies: number;
  /** The LLM's own overall impact: a control, not stored yet (measured by eval:rice). */
  llmImpact: number;
  riceRationale: string;
  summary: string | null;
  groupingConfidence: GroupingConfidence;
  groupingDifferences: string | null;
}

const CONFIDENCE_ORDER: GroupingConfidence[] = ["low", "medium", "high"];
/** Two answers merged: the least confident one wins, the PO must check. */
export function lowestConfidence(a: GroupingConfidence, b: GroupingConfidence): GroupingConfidence {
  return CONFIDENCE_ORDER[Math.min(CONFIDENCE_ORDER.indexOf(a), CONFIDENCE_ORDER.indexOf(b))] ?? "low";
}

export interface AnalysisPlan {
  creates: { evolution: NewEvolution; sources: PlanSource[] }[];
  updates: { id: string; proposal: EvolutionProposal; sources: PlanSource[] }[];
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
    /** Clarity of the requests already behind each existing evolution (null = older analysis). */
    existingClarities?: Record<string, (Clarity | null)[]>;
    /** Signals of the requests already behind each existing evolution (null = older analysis). */
    existingRequestSignals?: Record<string, (RequestSignals | null)[]>;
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
      .map((s) => ({ feedbackId: s.feedbackId, quote: cleanQuote(s.quote, context.bodies[s.feedbackId]), clarity: s.clarity ?? null, signals: s.signals ?? null }));
    if (sources.length === 0) continue;
    sources.forEach((s) => assigned.add(s.feedbackId));

    // Impact and confidence come from the signals, computed here, never from the model.
    // The signals come from all the requests (old and new): set once merged (finalize below).
    const signals: RiceSignals = { blocking: "unknown", frequency: "unknown", breadth: "unknown", clarity: "partial", agreement: item.agreement };
    const rice = { impact: 0, confidence: 0, effort: effortFromSize(item.effortSize) };

    if (item.existingEvolutionId && existing.has(item.existingEvolutionId)) {
      const current = updatesById.get(item.existingEvolutionId);
      if (current) {
        current.sources.push(...sources.filter((s) => !current.sources.some((c) => c.feedbackId === s.feedbackId)));
        current.proposal.groupingConfidence = lowestConfidence(current.proposal.groupingConfidence, item.groupingConfidence);
        current.proposal.groupingDifferences ??= item.groupingDifferences;
      } else {
        const update = {
          id: item.existingEvolutionId,
          proposal: { rice, signals, effortSize: item.effortSize, companies: 0, llmImpact: IMPACT_OF_LEVEL[item.overallImpact] ?? 1, riceRationale: item.rationale.trim(), summary: item.summary.trim() || null, groupingConfidence: item.groupingConfidence, groupingDifferences: item.groupingDifferences },
          sources,
        };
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
      sameTitle.evolution.groupingConfidence = lowestConfidence(sameTitle.evolution.groupingConfidence, item.groupingConfidence);
      sameTitle.evolution.groupingDifferences ??= item.groupingDifferences;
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
        effortSize: item.effortSize,
        llmImpact: IMPACT_OF_LEVEL[item.overallImpact] ?? 1,
        riceRationale: item.rationale.trim(),
        groupingConfidence: item.groupingConfidence,
        groupingDifferences: item.groupingDifferences,
      } satisfies NewEvolution,
      sources,
    };
    createsByTitle.set(key, create);
    plan.creates.push(create);
  }

  // Each signal combines the requests of the evolution (old and new): clarity = the best one, the
  // others as in combineRequestSignals. Then impact and confidence, with the distinct companies.
  const finalize = (target: { signals: RiceSignals; rice: Omit<Rice, "reach">; companies?: number }, sources: PlanSource[], existingId: string | null) => {
    const details = combineRequestSignals([...(existingId ? (context.existingRequestSignals?.[existingId] ?? []) : []), ...sources.map((s) => s.signals)]);
    Object.assign(target.signals, legacySignals(details), { details });
    target.signals.clarity = clarityOf([...(existingId ? (context.existingClarities?.[existingId] ?? []) : []), ...sources.map((s) => s.clarity)]);
    target.rice.impact = impactFromSignals(target.signals);
    const companies = new Set([
      ...(existingId ? (context.existingCompanies?.[existingId] ?? []) : []),
      ...sources.map((s) => context.companyOf?.[s.feedbackId] ?? `feedback:${s.feedbackId}`),
    ]).size;
    target.rice.confidence = confidenceFromSignals(target.signals, companies);
    if ("companies" in target) target.companies = companies;
  };
  for (const create of plan.creates) finalize(create.evolution, create.sources, null);
  for (const update of plan.updates) finalize(update.proposal, update.sources, update.id);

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
