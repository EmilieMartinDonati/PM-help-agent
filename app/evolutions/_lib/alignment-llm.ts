import { generateText, Output } from "ai";
import { trackLlm } from "@/lib/llm-usage";
import { z } from "zod";
import type { ResolvedModel } from "@/lib/llm";
import type { StrategicFit } from "./types";

/*
 * Strategic alignment: one small LLM call judges a batch of evolutions
 * against the six-month strategy. Separate from the grouping, so a new
 * strategy re-classifies every evolution without re-reading the feedbacks
 * (titles and summaries only: cheap). Not server-only so scripts can run it.
 */

export const ALIGNMENT_BATCH_SIZE = 40;

export const alignmentOutputSchema = z.object({
  evolutions: z.array(
    z.object({
      id: z.string().describe("Id de l'évolution, recopié exactement."),
      fit: z.enum(["aligned", "neutral", "off"]).describe("aligned : contribue directement à un axe de la stratégie ; off : la stratégie l'exclut ou la repousse explicitement ; neutral : la stratégie n'en dit rien."),
      reason: z.string().describe("Une phrase en français qui cite entre « » le passage de la stratégie qui justifie le choix."),
    }),
  ),
});

const SYSTEM_PROMPT = `Tu aides le product owner d'un SaaS de gestion de projet. Tu reçois la stratégie de l'entreprise pour les six prochains mois, puis des évolutions demandées par les clients.

Pour chaque évolution, juge son alignement avec la stratégie :
- aligned : elle sert directement un axe que la stratégie cite (un objectif, une cible, un module mis en avant).
- off : la stratégie l'exclut, la repousse ou dit que ce n'est pas une priorité.
- neutral : la stratégie n'en parle pas. Dans le doute, neutral : ne force pas un rapprochement lointain.
Justifie en une phrase en citant entre « » le court passage de la stratégie concerné (pour neutral : « La stratégie n'en parle pas. »).
Le nombre de clients qui demandent l'évolution n'entre pas en compte : juge uniquement l'alignement.
Réponds pour chaque évolution reçue, avec son id exact.`;

export interface AlignmentItem {
  id: string;
  title: string;
  problem: string;
  summary: string;
}

export function alignmentSystemPrompt(schemaInPrompt = false): string {
  return [SYSTEM_PROMPT, schemaInPrompt ? `Réponds uniquement avec un objet JSON valide qui respecte ce schéma JSON :\n${JSON.stringify(z.toJSONSchema(alignmentOutputSchema))}` : ""]
    .filter(Boolean)
    .join("\n\n");
}

export async function alignWithLlm(
  strategy: string,
  items: AlignmentItem[],
  resolved: ResolvedModel,
): Promise<{ fits: { id: string; fit: StrategicFit; reason: string }[]; usage: { inputTokens: number; outputTokens: number } }> {
  const { output, usage } = await trackLlm({ usage: "alignment", model: resolved.label, metadata: { items: items.length } }, () =>
    generateText({
      model: resolved.model,
      providerOptions: resolved.providerOptions,
      output: Output.object({ schema: alignmentOutputSchema }),
      system: alignmentSystemPrompt(resolved.schemaInPrompt),
      prompt: [`Stratégie des six prochains mois :\n${strategy}`, `Évolutions (JSON) :\n${JSON.stringify(items)}`].join("\n\n"),
      temperature: 0,
      // Retries (rate limits, server errors) are handled by trackLlm.
      maxRetries: 0,
    }),
  );
  return { fits: output.evolutions, usage: { inputTokens: usage.inputTokens ?? 0, outputTokens: usage.outputTokens ?? 0 } };
}
