import { generateText, Output } from "ai";
import { trackLlm } from "@/lib/llm-usage";
import { z } from "zod";
import type { Module } from "@/app/configuration/_lib/types";
import type { ResolvedModel } from "@/lib/llm";
import { analysisOutputSchema, type AnalysisEvolution } from "./analysis-schema";

/*
 * One LLM call groups a batch of feature requests into evolutions, given the
 * existing ones. Not server-only so scripts can run it.
 */

export const ANALYSIS_BATCH_SIZE = 20;
const MAX_CHARS_PER_FEEDBACK = 1200;

const SYSTEM_PROMPT = `Tu aides le product owner d'un SaaS de gestion de projet à regrouper les demandes de fonctionnalités de ses clients en « évolutions ».

Pour le lot de feedbacks fourni :
- Regroupe les demandes qui expriment le même besoin, même formulées différemment (« export Excel » et « sortir les rapports en .xlsx » vont ensemble).
- Rattache une demande à une évolution existante (existingEvolutionId) dès qu'elle exprime le même besoin ; sinon crée une évolution (existingEvolutionId null).
- Un feedback peut nourrir plusieurs évolutions s'il contient plusieurs demandes : cite alors l'extrait correspondant pour chacune.
- Ignore les parties qui signalent un bug : seules les demandes de fonctionnalités comptent.
- moduleId : le module du catalogue concerné, y compris pour une nouvelle fonctionnalité (des tâches récurrentes relèvent du module des tâches) ; null seulement si aucun module ne s'en approche. La criticité du module compte dans la priorisation.
- kind : already_exists si une fonctionnalité du catalogue couvre déjà la demande (donne son featureId) ; improvement si la demande améliore une fonctionnalité du catalogue (donne son featureId) ; sinon new_feature.
- Réponds aux questions factuelles sur les messages (blocking, frequency, breadth, clarity, agreement) d'après ce que les clients écrivent, sans deviner : le code en déduit l'impact et la confiance. Ne tiens compte ni de la criticité du module ni de la stratégie : le code les applique à part.
- effortSize : une estimation sans accès au code ; raisonne sur l'ampleur fonctionnelle (une application mobile est XL, un nouveau format d'export est S).
- Titres, problèmes, résumés et justifications en français, courts et concrets.
- Recopie exactement les ids des feedbacks et des évolutions existantes.`;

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

/** The system prompt, with the team's instructions (Agent tab → Analyse) at the end. */
export function analysisSystemPrompt(instructions = "", schemaInPrompt = false): string {
  return [
    SYSTEM_PROMPT,
    instructions,
    schemaInPrompt ? `Réponds uniquement avec un objet JSON valide qui respecte ce schéma JSON :\n${JSON.stringify(z.toJSONSchema(analysisOutputSchema))}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export async function analyzeWithLlm(
  feedbacks: AnalysisInput[],
  existing: ExistingEvolutionBrief[],
  modules: Module[],
  resolved: ResolvedModel,
  instructions = "",
): Promise<{ evolutions: AnalysisEvolution[]; usage: { inputTokens: number; outputTokens: number } }> {
  const system = analysisSystemPrompt(instructions, resolved.schemaInPrompt);

  const catalog = modules.map((m) => ({
    id: m.id,
    name: m.name,
    features: m.features.map((f) => ({ id: f.id, name: f.name, description: f.description })),
  }));
  const items = feedbacks.map((f) => ({ id: f.id, canal: f.source, sujet: f.subject, texte: f.body.slice(0, MAX_CHARS_PER_FEEDBACK) }));

  const { output, usage } = await trackLlm({ usage: "analysis", model: resolved.label, metadata: { items: feedbacks.length } }, () =>
    generateText({
      model: resolved.model,
      providerOptions: resolved.providerOptions,
      output: Output.object({ schema: analysisOutputSchema }),
      system,
      prompt: [
        `Catalogue des modules et fonctionnalités (JSON) :\n${JSON.stringify(catalog)}`,
        `Évolutions existantes (JSON) :\n${JSON.stringify(existing)}`,
        `Demandes à analyser (JSON) :\n${JSON.stringify(items)}`,
      ].join("\n\n"),
      temperature: 0.2,
      maxRetries: 1,
    }),
  );

  return { evolutions: output.evolutions, usage: { inputTokens: usage.inputTokens ?? 0, outputTokens: usage.outputTokens ?? 0 } };
}
