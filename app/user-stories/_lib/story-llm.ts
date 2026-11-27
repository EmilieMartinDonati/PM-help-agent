import { generateText, Output } from "ai";
import { trackLlm } from "@/lib/llm-usage";
import { z } from "zod";
import type { ResolvedModel } from "@/lib/llm";

/*
 * One call writes the user story of an accepted evolution (one evolution, one need, one story). Required and
 * nullable fields, no min/max: strict structured outputs accept it; limits
 * are enforced in code (plan.ts). Not server-only so scripts can run it.
 */

export const storiesOutputSchema = z.object({
  story: z.object({
    personaId: z.string().nullable().describe("Id du persona principal, pris dans la liste et recopié exactement ; null si aucun ne correspond."),
    personaName: z.string().describe("Le nom du persona principal (celui de la liste, ou un nom court si aucun ne correspond)."),
    need: z.string().describe("Ce qui suit « je veux pouvoir » : une action dans son travail, formulée comme un besoin, sans solution technique."),
    benefit: z.string().describe("Ce qui suit « afin de » : la valeur métier."),
    development: z.string().describe("Ce qu'il faut construire dans le produit, en une ou deux phrases."),
    acceptanceCriteria: z.array(z.string()).describe("De trois à six critères au format « Étant donné…, quand…, alors… », vérifiables."),
  }),
  otherNeeds: z.array(z.string()).describe("Les besoins nettement différents repérés dans les demandes, qui mériteraient leur propre évolution (une phrase chacun). Vide le plus souvent."),
  toDig: z.boolean().describe("true si les messages ne donnent qu'une solution, sans permettre de comprendre le besoin."),
  questions: z.array(z.string()).describe("Si toDig : les questions à poser aux clients. Sinon vide."),
});

export type StoriesOutput = z.infer<typeof storiesOutputSchema>;

const PROMPT = `Tu es l'assistant du product owner d'un SaaS de gestion de projet. Une évolution vient d'être acceptée : rédige ses user stories.

Tu reçois l'évolution, les messages des clients qui l'ont demandée, la stratégie de l'entreprise et la liste des personas.

- Rédige UNE seule user story : une évolution correspond à un besoin. Ne fais pas une story par persona.
- Déduis des messages qui a principalement le besoin (pas forcément l'auteur : une cheffe de projet peut écrire pour ses clients) et choisis ce persona dans la liste, avec son id. Si aucun ne correspond, donne un nom court avec personaId null.
- Format : « En tant que [persona], je veux pouvoir [need], afin de [benefit]. »
- need est un besoin métier, pas une solution : « envoyer l'avancement du projet à mon client », pas « exporter en PDF ». Les solutions proposées par les clients vont dans development.
- De trois à six critères d'acceptation « Étant donné…, quand…, alors… », vérifiables par un testeur.
- Si certaines demandes expriment un besoin nettement différent (pas une variante), ne l'intègre pas : cite-le dans otherNeeds pour qu'il soit traité à part.
- Si les messages ne donnent qu'une solution sans qu'on comprenne le besoin, toDig = true avec les questions à poser aux clients.
- Français, court et concret, aucun chiffre inventé.`;

export function storiesSystemPrompt(schemaInPrompt = false): string {
  return schemaInPrompt ? `${PROMPT}\n\nRéponds uniquement avec un objet JSON valide qui respecte ce schéma JSON :\n${JSON.stringify(z.toJSONSchema(storiesOutputSchema))}` : PROMPT;
}

export interface StoriesInput {
  evolution: { title: string; problem: string; summary: string; module: string | null; feature: string | null };
  messages: { id: string; entreprise: string | null; texte: string }[];
  strategy: string;
  personas: { id: string; name: string; description: string }[];
}

export async function storiesWithLlm(input: StoriesInput, resolved: ResolvedModel): Promise<{ output: StoriesOutput; usage: { inputTokens: number; outputTokens: number } }> {
  const { output, usage } = await trackLlm({ usage: "user_stories", model: resolved.label, metadata: { items: 1 } }, () =>
    generateText({
      model: resolved.model,
      providerOptions: resolved.providerOptions,
      output: Output.object({ schema: storiesOutputSchema }),
      system: storiesSystemPrompt(resolved.schemaInPrompt),
      prompt: [
        `Évolution (JSON) :\n${JSON.stringify(input.evolution)}`,
        `Messages des clients (JSON) :\n${JSON.stringify(input.messages)}`,
        `Stratégie des six prochains mois :\n${input.strategy || "(non renseignée)"}`,
        `Personas (JSON) :\n${JSON.stringify(input.personas)}`,
      ].join("\n\n"),
      temperature: 0.4,
      maxRetries: 1,
    }),
  );
  return { output, usage: { inputTokens: usage.inputTokens ?? 0, outputTokens: usage.outputTokens ?? 0 } };
}
