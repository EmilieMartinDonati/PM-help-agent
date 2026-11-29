import { generateText, Output } from "ai";
import { trackLlm } from "@/lib/llm-usage";
import { z } from "zod";
import type { Module } from "@/app/configuration/_lib/types";
import type { AnalysisModels, ResolvedModel } from "@/lib/llm";
import { MISSING_ESTIMATE_RATIONALE } from "./rice-source";
import { groupingOutputSchema, riceOutputSchema, type AnalysisEvolution, type Group, type RiceEstimate } from "./analysis-schema";

/*
 * Two LLM calls per batch of feature requests, each logged in llm_calls:
 * 1. the grouping (usage "grouping"): sources, synthetic summary, confidence
 *    in the grouping and differences between the requests;
 * 2. the RICE signals of the groups found (usage "rice").
 * Each function takes its own model (lib/llm.ts: GROUPING_MODEL, RICE_MODEL).
 * Not server-only so scripts can run it.
 */

export const ANALYSIS_BATCH_SIZE = 20;
const MAX_CHARS_PER_FEEDBACK = 1200;
/** For the RICE call: enough of each message to judge frequency and blocking. */
const MAX_CHARS_FOR_RICE = 600;
/** Requests already behind an existing evolution, re-read by the RICE call. */
const MAX_EXISTING_QUOTES = 10;

const GROUPING_PROMPT = `Tu aides le product owner d'un SaaS de gestion de projet à regrouper les demandes de fonctionnalités de ses clients en « évolutions ».

Pour le lot de feedbacks fourni :
- Regroupe les demandes qui expriment le même besoin, même formulées différemment (« export Excel » et « sortir les rapports en .xlsx » vont ensemble).
- Rattache une demande à une évolution existante (existingEvolutionId) dès qu'elle exprime le même besoin ; sinon crée une évolution (existingEvolutionId null).
- Un feedback peut nourrir plusieurs évolutions s'il contient plusieurs demandes : cite alors l'extrait correspondant pour chacune.
- Ignore les parties qui signalent un bug : seules les demandes de fonctionnalités comptent.
- moduleId : le module du catalogue concerné, y compris pour une nouvelle fonctionnalité (des tâches récurrentes relèvent du module des tâches) ; null seulement si aucun module ne s'en approche.
- kind : already_exists si une fonctionnalité du catalogue couvre déjà la demande (donne son featureId) ; improvement si la demande améliore une fonctionnalité du catalogue (donne son featureId) ; sinon new_feature.
- summary : un résumé synthétique du besoin commun, pas une liste des messages.
- confidence : ta confiance dans le regroupement lui-même, pas dans l'intérêt du besoin. Dans le doute, mets low : le PO vérifiera.
- differences : ce qui distingue les demandes regroupées (formats, périmètre, public…), ou null.
- Tu ne juges ni l'impact, ni l'effort, ni la priorité : un autre appel s'en charge.
- Titres, problèmes et résumés en français, courts et concrets.
- Recopie exactement les ids des feedbacks et des évolutions existantes.`;

const RICE_PROMPT = `Tu aides le product owner d'un SaaS de gestion de projet à estimer des besoins clients déjà regroupés.

Pour chaque besoin fourni (ref g1, g2…), d'après les demandes des clients :
- requests : juge chaque nouvelle demande seule (son id), sans tenir compte des autres : clarté, gravité, coût du contournement, fréquence, portée et enjeu commercial. Le code fait la synthèse entre les demandes et en déduit l'impact et la confiance.
- Lis ce que le client écrit, sans deviner. « On recrée les tâches à la main chaque semaine » est un contournement coûteux (des heures par semaine), pas du confort. Une simple question (« est-ce prévu ? ») ne dit rien de la gêne : gravité unknown.
- Ne mélange pas la gêne des clients avec la difficulté technique : celle-ci ne compte que dans l'effort.
- agreement : les demandes du besoin disent-elles la même chose ?
- Si les messages ne disent rien du blocage, de la fréquence ou de la portée, réponds unknown plutôt que de supposer : c'est une information utile, le code en tient compte.
- Ne tiens compte ni de la criticité du module ni de la stratégie : le code les applique à part.
- overallImpact : ton propre jugement global de la gêne pour les clients (minimal à massive), en lisant toutes les demandes, sans tenir compte de la criticité, de la stratégie ni de la difficulté technique. Il sert de contrôle : le code calcule l'impact à partir des signaux.
- effortSize : une estimation sans accès au code ; raisonne sur l'ampleur fonctionnelle (une application mobile est XL, un nouveau format d'export est S).
- rationale : en français, une ou deux phrases qui citent les clients.
- Une estimation par besoin, avec sa ref recopiée exactement.`;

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

export function groupingSystemPrompt(instructions = "", schemaInPrompt = false): string {
  return withSchema(GROUPING_PROMPT, instructions, schemaInPrompt ? groupingOutputSchema : null);
}

export function riceSystemPrompt(instructions = "", schemaInPrompt = false): string {
  return withSchema(RICE_PROMPT, instructions, schemaInPrompt ? riceOutputSchema : null);
}

/** Both prompts, for the Agent tab. The team's instructions (Agent → Analyse) go at the end of each. */
export function analysisSystemPrompt(instructions = ""): string {
  return `── Appel 1 : regroupement ──\n\n${groupingSystemPrompt(instructions)}\n\n── Appel 2 : signaux RICE ──\n\n${riceSystemPrompt(instructions)}`;
}

function catalogOf(modules: Module[]) {
  return modules.map((m) => ({
    id: m.id,
    name: m.name,
    features: m.features.map((f) => ({ id: f.id, name: f.name, description: f.description })),
  }));
}

/** Call 1: which requests go together. */
export async function groupWithLlm(
  feedbacks: AnalysisInput[],
  existing: ExistingEvolutionBrief[],
  modules: Module[],
  resolved: ResolvedModel,
  instructions = "",
): Promise<{ groups: Group[]; usage: Usage }> {
  const items = feedbacks.map((f) => ({ id: f.id, canal: f.source, sujet: f.subject, texte: f.body.slice(0, MAX_CHARS_PER_FEEDBACK) }));
  const { output, usage } = await trackLlm({ usage: "grouping", model: resolved.label, metadata: { items: feedbacks.length } }, () =>
    generateText({
      model: resolved.model,
      providerOptions: resolved.providerOptions,
      output: Output.object({ schema: groupingOutputSchema }),
      system: groupingSystemPrompt(instructions, resolved.schemaInPrompt),
      prompt: [
        `Catalogue des modules et fonctionnalités (JSON) :\n${JSON.stringify(catalogOf(modules))}`,
        `Évolutions existantes (JSON) :\n${JSON.stringify(existing)}`,
        `Demandes à regrouper (JSON) :\n${JSON.stringify(items)}`,
      ].join("\n\n"),
      temperature: 0.2,
      // Retries (rate limits, server errors) are handled by trackLlm.
      maxRetries: 0,
    }),
  );
  return { groups: output.groups, usage: { inputTokens: usage.inputTokens ?? 0, outputTokens: usage.outputTokens ?? 0 } };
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

/** When the RICE call skipped a group: neutral signals, flagged for the product owner. */
const MISSING_ESTIMATE: Omit<RiceEstimate, "ref" | "requests"> = {
  agreement: "similar",
  overallImpact: "medium",
  effortSize: "M",
  rationale: MISSING_ESTIMATE_RATIONALE,
};

/** A group with its RICE signals: what analysis-plan.ts receives. */
export function mergeGroups(groups: Group[], estimates: Map<string, RiceEstimate>): AnalysisEvolution[] {
  return groups.map((g, i) => {
    const { confidence, differences, ...group } = g;
    const e = estimates.get(`g${i + 1}`);
    const signals: Omit<RiceEstimate, "ref" | "requests"> = e
      ? { agreement: e.agreement, overallImpact: e.overallImpact, effortSize: e.effortSize, rationale: e.rationale }
      : MISSING_ESTIMATE;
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
 * Both calls, each with its own model. Groups without a source of this batch
 * are dropped before the RICE call (no tokens spent on them).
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

  const rice = await estimateRiceWithLlm(groups, feedbacks, modules, models.rice, instructions, existingQuotes);
  return {
    evolutions: mergeGroups(groups, rice.estimates),
    usage: { inputTokens: grouping.usage.inputTokens + rice.usage.inputTokens, outputTokens: grouping.usage.outputTokens + rice.usage.outputTokens },
  };
}
