import { generateText, Output } from "ai";
import { trackLlm } from "@/lib/llm-usage";
import { z } from "zod";
import type { Module } from "@/app/configuration/_lib/types";
import type { ResolvedModel } from "@/lib/llm";
import { triageOutputSchema, type TriageResult } from "./triage-schema";

/*
 * One LLM call triages a whole batch of feedbacks: the system prompt and the
 * catalog are sent once per batch rather than once per message.
 * Not server-only so scripts/evals/eval-triage.mts can run it on the demo data.
 */

export const TRIAGE_BATCH_SIZE = 20;
/** Long emails are cut: the start says whether it's a bug or a request. */
const MAX_CHARS_PER_FEEDBACK = 1500;

const SYSTEM_PROMPT = `Tu tries les retours clients d'un SaaS de gestion de projet (projets, tâches, vues Kanban/Gantt, collaboration, équipes et permissions, suivi du temps, rapports, intégrations, abonnement).

Pour chaque feedback, réponds :
- isBug : le message signale-t-il un dysfonctionnement actuel ? Une fonctionnalité qui n'existe pas n'est pas un bug. Une question d'utilisation (« comment faire… ? ») n'est pas un bug.
- isFeatureRequest : le message demande-t-il une fonctionnalité nouvelle ou une amélioration ? Un même message peut être un bug ET une demande.
- Si c'est un bug : bugSummary (une phrase courte), moduleId et featureId pris dans le catalogue (featureId null si aucune ne correspond clairement), et isBlocking (des utilisateurs ne peuvent plus travailler : page blanche, connexion impossible, paiement impossible, perte de données).
- Si ce n'est pas un bug : bugSummary, moduleId, featureId et isBlocking à null.
Un compliment ou une question de support : isBug false et isFeatureRequest false.
Recopie exactement l'id de chaque feedback.`;

export interface TriageInput {
  id: string;
  source: string;
  subject: string | null;
  body: string;
}

export interface TriageUsage {
  inputTokens: number;
  outputTokens: number;
}

function catalogFor(modules: Module[]) {
  return modules.map((m) => ({
    id: m.id,
    name: m.name,
    features: m.features.map((f) => ({ id: f.id, name: f.name })),
  }));
}

/** The system prompt, with the team's instructions (Agent tab → Tri) at the end. */
export function triageSystemPrompt(instructions = "", schemaInPrompt = false): string {
  return [
    SYSTEM_PROMPT,
    instructions,
    schemaInPrompt ? `Réponds uniquement avec un objet JSON valide qui respecte ce schéma JSON :\n${JSON.stringify(z.toJSONSchema(triageOutputSchema))}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export async function triageWithLlm(
  feedbacks: TriageInput[],
  modules: Module[],
  resolved: ResolvedModel,
  instructions = "",
): Promise<{ results: TriageResult[]; usage: TriageUsage }> {
  const system = triageSystemPrompt(instructions, resolved.schemaInPrompt);

  const items = feedbacks.map((f) => ({
    id: f.id,
    canal: f.source,
    sujet: f.subject,
    texte: f.body.slice(0, MAX_CHARS_PER_FEEDBACK),
  }));

  const { output, usage } = await trackLlm({ usage: "triage", model: resolved.label, metadata: { items: feedbacks.length } }, () =>
    generateText({
      model: resolved.model,
      providerOptions: resolved.providerOptions,
      output: Output.object({ schema: triageOutputSchema }),
      system,
      prompt: `Catalogue des modules et fonctionnalités (JSON) :\n${JSON.stringify(catalogFor(modules))}\n\nFeedbacks à trier (JSON) :\n${JSON.stringify(items)}`,
      temperature: 0,
      // Retries (rate limits, server errors) are handled by trackLlm.
      maxRetries: 0,
    }),
  );

  // Keep only answers about feedbacks we sent, once each.
  const expected = new Set(feedbacks.map((f) => f.id));
  const seen = new Set<string>();
  const results = output.results.filter((r) => expected.has(r.feedbackId) && !seen.has(r.feedbackId) && seen.add(r.feedbackId));

  return { results, usage: { inputTokens: usage.inputTokens ?? 0, outputTokens: usage.outputTokens ?? 0 } };
}
