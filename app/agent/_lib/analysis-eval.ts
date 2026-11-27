import type { Module } from "@/app/configuration/_lib/types";
import { ANALYSIS_BATCH_SIZE, analyzeWithLlm, type AnalysisInput, type ExistingEvolutionBrief } from "@/app/evolutions/_lib/analysis-llm";
import { planAnalysis } from "@/app/evolutions/_lib/analysis-plan";
import type { AnalysisEvolution } from "@/app/evolutions/_lib/analysis-schema";
import { heuristicAnalysis } from "@/app/evolutions/_lib/heuristic-analysis";
import type { EvolutionKind, Rice } from "@/app/evolutions/_lib/types";
import { companyKey, type RiceSignals } from "@/app/evolutions/_lib/rice-signals";
import { REQUEST_TOPICS, simulatedEmails, simulatedReviews, simulatedTickets, type RequestTopic } from "@/app/issues/_lib/simulated-data";
import type { ResolvedModel } from "@/lib/llm";
import { instructionsBlock } from "./rules";
import type { RuleSet } from "./types";

/*
 * Measures the grouping of feature requests into evolutions, on the
 * annotated demo feedbacks. The triage is taken as perfect (only the
 * feedbacks that contain a request are sent), so this measures the analysis
 * alone. Batches of 20, in arrival order, each batch seeing the evolutions
 * created by the previous ones: like production, but in memory.
 * Used by the "Tester" button of Agent → Analyse and by `npm run eval:analysis`.
 * Not server-only so the script can import it.
 */

export interface TopicRow {
  topic: RequestTopic;
  label: string;
  /** Feedbacks that ask for it. */
  expected: number;
  /** Of those, attached to an evolution about this topic. */
  found: number;
  /** Evolutions about this topic: more than one = split. */
  evolutions: string[];
}

export interface AnalysisEvalResult {
  mode: string;
  rulesVersion: string;
  feedbacks: number;
  /** (feedback, topic) pairs expected. */
  expectedPairs: number;
  /** Expected pairs attached to an evolution about that topic. */
  foundPairs: number;
  /** Feedback → evolution links. */
  links: number;
  /** Links to an evolution whose topic the feedback does ask for. */
  correctLinks: number;
  evolutions: number;
  /** Topics expected. */
  topics: number;
  /** Topics spread over more than one evolution. */
  splitTopics: number;
  /** Evolutions mixing needs: at least one source that does not ask for their topic. */
  mixedEvolutions: number;
  /** Evolutions with the right kind (new, improvement, already exists). */
  correctKind: number;
  /** Evolutions on an existing feature attached to the right one. */
  correctFeature: number;
  featureExpected: number;
  /** Feedbacks attached to nothing. */
  unassigned: number;
  rows: TopicRow[];
  mistakes: string[];
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
}

export interface Item extends AnalysisInput {
  expected: RequestTopic[];
  /** Company key (rice-signals), like in production. */
  company: string;
}

/** Interleaved like real arrivals: a review, a ticket, an email… */
export function items(): Item[] {
  const lists = [
    simulatedReviews.map((r) => ({ id: r.id, source: "trustpilot", subject: r.title, body: r.text, expected: r.expected.requests, company: companyKey({ authorEmail: null, authorName: r.name, feedbackId: r.id }) })),
    simulatedTickets.map((t) => ({ id: t.id, source: "gorgias", subject: t.subject, body: t.message, expected: t.expected.requests, company: companyKey({ authorEmail: t.email, authorName: t.name, feedbackId: t.id }) })),
    simulatedEmails.map((e) => ({ id: e.id, source: "email", subject: e.subject, body: e.text, expected: e.expected.requests, company: companyKey({ authorEmail: e.email, authorName: e.name, feedbackId: e.id }) })),
  ];
  const out: Item[] = [];
  for (let i = 0; i < Math.max(...lists.map((l) => l.length)); i++) for (const list of lists) if (list[i]) out.push(list[i]!);
  return out.filter((item) => item.expected.length > 0);
}

export interface SimEvolution extends ExistingEvolutionBrief {
  kind: EvolutionKind;
  featureId: string | null;
  sources: string[];
  /** Latest values computed by the code from the model's signals. */
  rice: Omit<Rice, "reach">;
  signals: RiceSignals;
}

/** The grouping, batch by batch like production, in memory. */
export async function simulateAnalysis(
  modules: Module[],
  ruleSet: RuleSet,
  resolved: ResolvedModel | null,
): Promise<{ all: Item[]; evolutions: SimEvolution[]; topicOf: Map<string, RequestTopic | null>; unassigned: number; inputTokens: number; outputTokens: number }> {
  const all = items();
  const byId = new Map(all.map((i) => [i.id, i]));
  const evolutions: SimEvolution[] = [];
  const instructions = instructionsBlock(ruleSet.instructions);
  let inputTokens = 0;
  let outputTokens = 0;
  let unassigned = 0;

  for (let i = 0; i < all.length; i += ANALYSIS_BATCH_SIZE) {
    const batch = all.slice(i, i + ANALYSIS_BATCH_SIZE);
    const existing = evolutions.map((e) => ({ id: e.id, title: e.title, summary: e.summary, kind: e.kind }));
    let answer: AnalysisEvolution[];
    if (resolved) {
      const llm = await analyzeWithLlm(batch, existing, modules, resolved, instructions);
      answer = llm.evolutions;
      inputTokens += llm.usage.inputTokens;
      outputTokens += llm.usage.outputTokens;
    } else {
      answer = heuristicAnalysis(batch, existing, modules);
    }
    // Same checks as production (ids, catalog, quotes).
    const plan = planAnalysis(answer, {
      pendingIds: batch.map((f) => f.id),
      existingIds: evolutions.map((e) => e.id),
      modules,
      bodies: Object.fromEntries(batch.map((f) => [f.id, f.body])),
      companyOf: Object.fromEntries(batch.map((f) => [f.id, f.company])),
      existingCompanies: Object.fromEntries(evolutions.map((e) => [e.id, e.sources.map((id) => byId.get(id)!.company)])),
    });
    for (const create of plan.creates) {
      evolutions.push({
        id: `evo-${evolutions.length + 1}`,
        title: create.evolution.title,
        summary: create.evolution.summary,
        kind: create.evolution.kind,
        featureId: create.evolution.featureId,
        sources: create.sources.map((s) => s.feedbackId),
        rice: create.evolution.rice,
        signals: create.evolution.signals,
      });
    }
    for (const update of plan.updates) {
      const target = evolutions.find((e) => e.id === update.id)!;
      if (update.proposal.summary) target.summary = update.proposal.summary;
      target.rice = update.proposal.rice;
      target.signals = update.proposal.signals;
      for (const s of update.sources) if (!target.sources.includes(s.feedbackId)) target.sources.push(s.feedbackId);
    }
    unassigned += plan.unassigned.length;
  }

  // The topic of an evolution: the one most of its sources ask for.
  const topicOf = new Map<string, RequestTopic | null>();
  for (const e of evolutions) {
    const votes = new Map<RequestTopic, number>();
    for (const id of e.sources) for (const t of byId.get(id)?.expected ?? []) votes.set(t, (votes.get(t) ?? 0) + 1);
    const best = [...votes.entries()].sort((a, b) => b[1] - a[1])[0];
    topicOf.set(e.id, best ? best[0] : null);
  }
  return { all, evolutions, topicOf, unassigned, inputTokens, outputTokens };
}

export async function evaluateAnalysis(modules: Module[], ruleSet: RuleSet, resolved: ResolvedModel | null): Promise<AnalysisEvalResult> {
  const started = Date.now();
  const { all, evolutions, topicOf, unassigned, inputTokens, outputTokens } = await simulateAnalysis(modules, ruleSet, resolved);
  const byId = new Map(all.map((i) => [i.id, i]));

  const mistakes: string[] = [];
  let links = 0;
  let correctLinks = 0;
  let mixedEvolutions = 0;
  let correctKind = 0;
  let correctFeature = 0;
  let featureExpected = 0;
  const found = new Set<string>();
  const featureName = (id: string | null) => modules.flatMap((m) => m.features).find((f) => f.id === id)?.name ?? null;

  for (const e of evolutions) {
    const topic = topicOf.get(e.id) ?? null;
    let wrong = 0;
    for (const id of e.sources) {
      links++;
      if (topic && byId.get(id)!.expected.includes(topic)) {
        correctLinks++;
        found.add(`${id}:${topic}`);
      } else {
        wrong++;
        mistakes.push(`« ${e.title} » contient ${id}, qui demande : ${byId.get(id)!.expected.map((t) => REQUEST_TOPICS[t].label).join(", ")}`);
      }
    }
    if (wrong > 0) mixedEvolutions++;
    if (!topic) continue;
    const expected = REQUEST_TOPICS[topic];
    if (e.kind === expected.kind) correctKind++;
    else mistakes.push(`« ${e.title} » : type attendu ${expected.kind}, obtenu ${e.kind}`);
    if (expected.feature) {
      featureExpected++;
      if (featureName(e.featureId) === expected.feature) correctFeature++;
      else mistakes.push(`« ${e.title} » : fonctionnalité attendue ${expected.feature}, obtenue ${featureName(e.featureId) ?? "aucune"}`);
    }
  }

  const topics = [...new Set(all.flatMap((i) => i.expected))];
  const rows: TopicRow[] = topics.map((topic) => {
    const asking = all.filter((i) => i.expected.includes(topic));
    const evos = evolutions.filter((e) => topicOf.get(e.id) === topic);
    if (evos.length > 1) mistakes.push(`« ${REQUEST_TOPICS[topic].label} » est coupé en ${evos.length} évolutions : ${evos.map((e) => `« ${e.title} »`).join(", ")}`);
    const lost = asking.filter((i) => !found.has(`${i.id}:${topic}`));
    if (lost.length) mistakes.push(`« ${REQUEST_TOPICS[topic].label} » : demande non retrouvée dans ${lost.map((i) => i.id).join(", ")}`);
    return { topic, label: REQUEST_TOPICS[topic].label, expected: asking.length, found: asking.length - lost.length, evolutions: evos.map((e) => e.title) };
  });

  return {
    mode: resolved?.label ?? "règles (sans LLM)",
    rulesVersion: ruleSet.version,
    feedbacks: all.length,
    expectedPairs: all.reduce((n, i) => n + i.expected.length, 0),
    foundPairs: found.size,
    links,
    correctLinks,
    evolutions: evolutions.length,
    topics: topics.length,
    splitTopics: rows.filter((r) => r.evolutions.length > 1).length,
    mixedEvolutions,
    correctKind,
    correctFeature,
    featureExpected,
    unassigned,
    rows: rows.sort((a, b) => b.expected - a.expected),
    mistakes,
    inputTokens,
    outputTokens,
    durationMs: Date.now() - started,
  };
}
