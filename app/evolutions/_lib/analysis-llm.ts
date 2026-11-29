import { generateText, Output } from "ai";
import { trackLlm } from "@/lib/llm-usage";
import { z } from "zod";
import type { Module } from "@/app/configuration/_lib/types";
import type { AnalysisModels, ResolvedModel } from "@/lib/llm";
import { MISSING_ESTIMATE_RATIONALE } from "./rice-source";
import { groupTopicsWithLlm, topicGroupingSystemPrompt } from "@/app/topics/_lib/grouping-llm";
import { topicGroupingOutputSchema } from "@/app/topics/_lib/grouping-schema";
import type { FeedbackSource } from "@/app/issues/_lib/types";
import { effortOutputSchema, riceOutputSchema, type AnalysisEvolution, type EffortEstimate, type Group, type RiceEstimate } from "./analysis-schema";

/*
 * Three LLM calls for the feature requests, each logged in llm_calls:
 * 1. the grouping (usage "grouping"): the call of every nature
 *    (app/topics/_lib/grouping-llm.ts, nature "request"), mapped here to
 *    evolutions: sources, kind, synthetic summary, confidence in the grouping
 *    and differences between the requests;
 * 2. the RICE signals of the groups found (usage "rice"), at the estimation;
 * 3. their effort size (usage "effort"), at the estimation: a plain estimate
 *    from the need and the product catalog, for now without the code.
 * Each call takes its own model (lib/llm.ts: steps grouping, rice, effort).
 * Not server-only so scripts can run it.
 */

export const ANALYSIS_BATCH_SIZE = 20;
/** For the RICE call: enough of each message to judge frequency and blocking. */
const MAX_CHARS_FOR_RICE = 600;
/** Requests already behind an existing evolution, re-read by the RICE call. */
const MAX_EXISTING_QUOTES = 10;

const RICE_PROMPT = `Tu aides le product owner d'un SaaS de gestion de projet à estimer des besoins clients déjà regroupés.

Pour chaque besoin fourni (ref g1, g2…), d'après les demandes des clients :
- requests : juge chaque nouvelle demande seule (son id), sans tenir compte des autres : clarté, gravité, coût du contournement, fréquence, portée et enjeu commercial. Le code fait la synthèse entre les demandes et en déduit l'impact et la confiance.
- Lis ce que le client écrit, sans deviner. « On recrée les tâches à la main chaque semaine » est un contournement coûteux (des heures par semaine), pas du confort. Une simple question (« est-ce prévu ? ») ne dit rien de la gêne : gravité unknown.
- Ne mélange pas la gêne des clients avec la difficulté technique : l'effort est estimé à part.
- agreement : les demandes du besoin disent-elles la même chose ?
- Si les messages ne disent rien du blocage, de la fréquence ou de la portée, réponds unknown plutôt que de supposer : c'est une information utile, le code en tient compte.
- Ne tiens compte ni de la criticité du module ni de la stratégie : le code les applique à part.
- overallImpact : ton propre jugement global de la gêne pour les clients (minimal à massive), en lisant toutes les demandes, sans tenir compte de la criticité, de la stratégie ni de la difficulté technique. Il sert de contrôle : le code calcule l'impact à partir des signaux.
- rationale : en français, une ou deux phrases qui citent les clients.
- Une estimation par besoin, avec sa ref recopiée exactement.`;

const EFFORT_PROMPT = `Tu aides l'équipe technique d'un SaaS de gestion de projet à estimer l'effort de développement de besoins clients déjà regroupés.

Pour chaque besoin fourni (ref g1, g2…), d'après son titre, son problème, son résumé, la fonctionnalité existante concernée et quelques extraits de demandes :
- reasoning : d'abord, en une ou deux phrases, ce qu'il faut construire (écrans, données, règles, intégrations, plateformes) et ce qui pèse le plus.
- effortSize : puis la taille, pour une petite équipe produit (un développeur front, un back) : XS quelques jours, S une semaine, M deux semaines, L un mois, XL deux mois ou plus.
- Tu n'as pas accès au code : raisonne sur l'ampleur fonctionnelle. Repères : un nouveau format d'export est S ; une option sur un écran existant est XS ou S ; une intégration avec un outil tiers est M ou L ; une nouvelle plateforme (application mobile) ou un mode hors-ligne est XL.
- Une amélioration d'une fonctionnalité existante coûte en général moins qu'une fonctionnalité nouvelle ; « existe déjà » (le client ne la trouve pas) est XS : il s'agit de la faire connaître ou de la rendre plus visible.
- Ne tiens compte ni de la gêne des clients, ni de leur nombre, ni de la stratégie : seulement de ce qu'il faut construire.
- En français. Une estimation par besoin, avec sa ref recopiée exactement.`;

/** Extracts of requests sent to the effort call: enough to see the scope. */
const MAX_QUOTES_FOR_EFFORT = 5;

export interface AnalysisInput {
  id: string;
  source: string;
  subject: string | null;
  body: string;
}

export interface ExistingEvolutionBrief {
  id: string;
  title: string;
  summary: string;
  kind: string;
}

type Usage = { inputTokens: number; outputTokens: number };

function withSchema(prompt: string, instructions: string, schema: z.ZodType | null): string {
  return [prompt, instructions, schema ? `Réponds uniquement avec un objet JSON valide qui respecte ce schéma JSON :\n${JSON.stringify(z.toJSONSchema(schema))}` : ""]
    .filter(Boolean)
    .join("\n\n");
}

/** The grouping prompt of the requests: the shared one, nature "request". */
export function groupingSystemPrompt(instructions = "", schemaInPrompt = false): string {
  return topicGroupingSystemPrompt("request", instructions, schemaInPrompt);
}

/** The grouping schema of the requests (for the evaluation versions). */
export const groupingOutputSchema = topicGroupingOutputSchema("request");

export function riceSystemPrompt(instructions = "", schemaInPrompt = false): string {
  return withSchema(RICE_PROMPT, instructions, schemaInPrompt ? riceOutputSchema : null);
}

export function effortSystemPrompt(instructions = "", schemaInPrompt = false): string {
  return withSchema(EFFORT_PROMPT, instructions, schemaInPrompt ? effortOutputSchema : null);
}

/** The three prompts, for the Agent tab. The team's instructions (Paramétrage → RICE) go at the end of each. */
export function analysisSystemPrompt(instructions = ""): string {
  return `── Appel 1 : regroupement ──\n\n${groupingSystemPrompt(instructions)}\n\n── Appel 2 : signaux RICE ──\n\n${riceSystemPrompt(instructions)}\n\n── Appel 3 : effort ──\n\n${effortSystemPrompt(instructions)}`;
}

/** Call 1: which requests go together (the shared grouping call, nature "request"). */
export async function groupWithLlm(
  feedbacks: AnalysisInput[],
  existing: ExistingEvolutionBrief[],
  modules: Module[],
  resolved: ResolvedModel,
  instructions = "",
): Promise<{ groups: Group[]; usage: Usage }> {
  const { groups, usage } = await groupTopicsWithLlm(
    "request",
    feedbacks.map((f) => ({ id: f.id, source: f.source as FeedbackSource, subject: f.subject, body: f.body, rating: null, bugSummary: null, moduleId: null, featureId: null, triagedAt: null })),
    existing.map((e) => ({ id: e.id, title: e.title, problem: "", summary: e.summary, kind: e.kind, moduleId: null, featureId: null })),
    modules,
    resolved,
    instructions,
  );
  return {
    groups: groups.map((g) => ({
      existingEvolutionId: g.existingTopicId,
      title: g.title,
      problem: g.problem,
      summary: g.summary,
      kind: g.kind ?? "new_feature",
      moduleId: g.moduleId,
      featureId: g.featureId,
      confidence: g.confidence,
      differences: g.differences,
      sources: g.sources.map((s) => ({ feedbackId: s.feedbackId, quote: s.quote })),
    })),
    usage,
  };
}

/** Call 2: the RICE signals of each group, keyed by ref (g1, g2…). */
export async function estimateRiceWithLlm(
  groups: Group[],
  feedbacks: AnalysisInput[],
  modules: Module[],
  resolved: ResolvedModel,
  instructions = "",
  existingQuotes: Record<string, string[]> = {},
): Promise<{ estimates: Map<string, RiceEstimate>; usage: Usage }> {
  const byId = new Map(feedbacks.map((f) => [f.id, f]));
  const names = new Map(modules.flatMap((m) => [[m.id, m.name] as const, ...m.features.map((f) => [f.id, `${m.name} › ${f.name}`] as const)]));
  const needs = groups.map((g, i) => ({
    ref: `g${i + 1}`,
    titre: g.title,
    probleme: g.problem,
    resume: g.summary,
    type: g.kind,
    module: (g.featureId && names.get(g.featureId)) || (g.moduleId && names.get(g.moduleId)) || null,
    nouvellesDemandes: g.sources.map((s) => ({ id: s.feedbackId, extrait: s.quote, message: byId.get(s.feedbackId)?.body.slice(0, MAX_CHARS_FOR_RICE) ?? null })),
    demandesPrecedentes: g.existingEvolutionId ? (existingQuotes[g.existingEvolutionId] ?? []).slice(0, MAX_EXISTING_QUOTES) : [],
  }));

  const { output, usage } = await trackLlm({ usage: "rice", model: resolved.label, metadata: { items: groups.length } }, () =>
    generateText({
      model: resolved.model,
      providerOptions: resolved.providerOptions,
      output: Output.object({ schema: riceOutputSchema }),
      system: riceSystemPrompt(instructions, resolved.schemaInPrompt),
      prompt: `Besoins à estimer (JSON) :\n${JSON.stringify(needs)}`,
      temperature: 0.2,
      // Retries (rate limits, server errors) are handled by trackLlm.
      maxRetries: 0,
    }),
  );
  return { estimates: new Map(output.estimates.map((e) => [e.ref, e])), usage: { inputTokens: usage.inputTokens ?? 0, outputTokens: usage.outputTokens ?? 0 } };
}

/** Call 3: the effort size of each group, keyed by ref (g1, g2…). */
export async function estimateEffortWithLlm(
  groups: Group[],
  modules: Module[],
  resolved: ResolvedModel,
  instructions = "",
): Promise<{ estimates: Map<string, EffortEstimate>; usage: Usage }> {
  const features = new Map(modules.flatMap((m) => m.features.map((f) => [f.id, { module: m.name, fonctionnalite: f.name, description: f.description }] as const)));
  const moduleNames = new Map(modules.map((m) => [m.id, m.name]));
  const needs = groups.map((g, i) => ({
    ref: `g${i + 1}`,
    titre: g.title,
    probleme: g.problem,
    resume: g.summary,
    type: g.kind,
    existant: (g.featureId && features.get(g.featureId)) || (g.moduleId ? { module: moduleNames.get(g.moduleId) ?? null } : null),
    extraits: g.sources.slice(0, MAX_QUOTES_FOR_EFFORT).map((s) => s.quote),
  }));

  const { output, usage } = await trackLlm({ usage: "effort", model: resolved.label, metadata: { items: groups.length } }, () =>
    generateText({
      model: resolved.model,
      providerOptions: resolved.providerOptions,
      output: Output.object({ schema: effortOutputSchema }),
      system: effortSystemPrompt(instructions, resolved.schemaInPrompt),
      prompt: `Besoins à estimer (JSON) :\n${JSON.stringify(needs)}`,
      temperature: 0.2,
      // Retries (rate limits, server errors) are handled by trackLlm.
      maxRetries: 0,
    }),
  );
  return { estimates: new Map(output.estimates.map((e) => [e.ref, e])), usage: { inputTokens: usage.inputTokens ?? 0, outputTokens: usage.outputTokens ?? 0 } };
}

/** The RICE and effort calls of the same groups, side by side. */
export async function estimateWithLlm(
  groups: Group[],
  feedbacks: AnalysisInput[],
  modules: Module[],
  models: Pick<AnalysisModels, "rice" | "effort">,
  instructions = "",
  existingQuotes: Record<string, string[]> = {},
): Promise<{ evolutions: AnalysisEvolution[]; usage: Usage }> {
  const [rice, effort] = await Promise.all([
    estimateRiceWithLlm(groups, feedbacks, modules, models.rice, instructions, existingQuotes),
    estimateEffortWithLlm(groups, modules, models.effort, instructions),
  ]);
  return {
    evolutions: mergeGroups(groups, rice.estimates, effort.estimates),
    usage: { inputTokens: rice.usage.inputTokens + effort.usage.inputTokens, outputTokens: rice.usage.outputTokens + effort.usage.outputTokens },
  };
}

/** When the RICE call skipped a group: neutral signals, flagged for the product owner. */
const MISSING_ESTIMATE: Omit<RiceEstimate, "ref" | "requests"> = {
  agreement: "similar",
  overallImpact: "medium",
  rationale: MISSING_ESTIMATE_RATIONALE,
};
/** When the effort call skipped a group (or was not made): the middle size. */
const MISSING_EFFORT: EffortEstimate["effortSize"] = "M";

/**
 * A group with its RICE signals and its effort: what analysis-plan.ts
 * receives. The effort's reasoning follows the RICE justification.
 */
export function mergeGroups(groups: Group[], estimates: Map<string, RiceEstimate>, efforts: Map<string, EffortEstimate> = new Map()): AnalysisEvolution[] {
  return groups.map((g, i) => {
    const { confidence, differences, ...group } = g;
    const e = estimates.get(`g${i + 1}`);
    const effort = efforts.get(`g${i + 1}`);
    const rice: Omit<RiceEstimate, "ref" | "requests"> = e
      ? { agreement: e.agreement, overallImpact: e.overallImpact, rationale: e.rationale }
      : MISSING_ESTIMATE;
    const reasoning = effort?.reasoning.trim();
    const signals = {
      ...rice,
      effortSize: effort?.effortSize ?? MISSING_EFFORT,
      rationale: reasoning && e ? `${rice.rationale.trim()} Effort ${effort!.effortSize} : ${reasoning}` : rice.rationale,
    };
    const judged = new Map((e?.requests ?? []).map((r) => [r.feedbackId, r]));
    const sources = group.sources.map((s) => {
      const r = judged.get(s.feedbackId);
      return {
        ...s,
        clarity: r?.clarity ?? null,
        signals: r ? { severity: r.severity, workaroundCost: r.workaroundCost, frequency: r.frequency, audience: r.audience, businessStakes: r.businessStakes } : null,
      };
    });
    return { ...group, ...signals, sources, groupingConfidence: confidence, groupingDifferences: differences?.trim() || null };
  });
}

/**
 * The grouping alone (the analysis of new requests, cron or "Regrouper"):
 * the RICE is estimated later, with "Estimer". The groups come back with
 * neutral signals, marked "not estimated".
 */
export async function groupRequestsWithLlm(
  feedbacks: AnalysisInput[],
  existing: ExistingEvolutionBrief[],
  modules: Module[],
  resolved: ResolvedModel,
  instructions = "",
): Promise<{ evolutions: AnalysisEvolution[]; usage: Usage }> {
  const grouping = await groupWithLlm(feedbacks, existing, modules, resolved, instructions);
  const ids = new Set(feedbacks.map((f) => f.id));
  const groups = grouping.groups.filter((g) => g.sources.some((s) => ids.has(s.feedbackId)));
  return { evolutions: mergeGroups(groups, new Map()), usage: grouping.usage };
}

/**
 * The three calls, each with its own model. Groups without a source of this
 * batch are dropped before the RICE and effort calls (no tokens spent on them).
 */
export async function analyzeWithLlm(
  feedbacks: AnalysisInput[],
  existing: ExistingEvolutionBrief[],
  modules: Module[],
  models: AnalysisModels,
  instructions = "",
  existingQuotes: Record<string, string[]> = {},
): Promise<{ evolutions: AnalysisEvolution[]; usage: Usage }> {
  const grouping = await groupWithLlm(feedbacks, existing, modules, models.grouping, instructions);
  const ids = new Set(feedbacks.map((f) => f.id));
  const groups = grouping.groups.filter((g) => g.sources.some((s) => ids.has(s.feedbackId)));
  if (groups.length === 0) return { evolutions: [], usage: grouping.usage };

  const estimate = await estimateWithLlm(groups, feedbacks, modules, models, instructions, existingQuotes);
  return {
    evolutions: estimate.evolutions,
    usage: { inputTokens: grouping.usage.inputTokens + estimate.usage.inputTokens, outputTokens: grouping.usage.outputTokens + estimate.usage.outputTokens },
  };
}
