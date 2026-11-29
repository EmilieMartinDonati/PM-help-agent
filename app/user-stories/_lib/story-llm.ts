import { generateText, Output } from "ai";
import { trackLlm } from "@/lib/llm-usage";
import { z } from "zod";
import type { ResolvedModel } from "@/lib/llm";
import { DEFAULT_STORY_FORMAT, SECTION_LABELS, STORY_SECTIONS, type StoryFormat } from "./story-format";

/*
 * The user story of an accepted evolution (one evolution, one need, one
 * story): written by one call, in the team's format (story-format.ts), then
 * proofread by a second one if the team asked for it. Required and nullable
 * fields, no min/max: strict structured outputs accept it; limits are
 * enforced in code (plan.ts). Not server-only so scripts can run it.
 */

export const storiesOutputSchema = z.object({
  story: z.object({
    personaId: z.string().nullable().describe("Id du persona principal, pris dans la liste et recopié exactement ; null si aucun ne correspond."),
    personaName: z.string().describe("Le nom du persona principal : celui de la liste, ou un rôle précis (jamais « utilisateur » tout court)."),
    need: z.string().describe("Ce qui suit « je veux pouvoir » : une action dans son travail, formulée comme un besoin, sans solution technique."),
    benefit: z.string().describe("Ce qui suit « afin de » (sans répéter « afin de » ni commencer par « pour ») : la valeur métier."),
    context: z.string().describe("Le problème vu par les clients et ce qu'ils font aujourd'hui, d'après leurs messages, en une ou deux phrases. Vide si la rubrique n'est pas demandée."),
    development: z.string().describe("Ce qu'il faut construire dans le produit, en une ou deux phrases."),
    inScope: z.array(z.string()).describe("Ce qui est inclus, en éléments courts. Vide si la rubrique n'est pas demandée."),
    outOfScope: z.array(z.string()).describe("Ce qui n'est pas inclus, alors qu'on pourrait le croire. Vide si la rubrique n'est pas demandée."),
    acceptanceCriteria: z
      .array(z.string())
      .describe("De trois à six critères « Étant donné…, quand…, alors… », un comportement testable chacun, sans doublon : les variantes d'une même règle tiennent dans un seul critère. Couvrir aussi les droits et un cas d'erreur."),
    nonFunctional: z.array(z.string()).describe("Exigences non fonctionnelles propres à ce besoin (droits, erreurs, accessibilité, performance). Vide si la rubrique n'est pas demandée."),
    successMetrics: z.array(z.string()).describe("Indicateurs produit qui diront si ça marche, sans cible chiffrée inventée. Ce ne sont pas des critères d'acceptation. Vide si la rubrique n'est pas demandée."),
    openQuestions: z.array(z.string()).describe("Ce que le PO doit trancher. Vide si la rubrique n'est pas demandée."),
  }),
  otherNeeds: z.array(z.string()).describe("Les besoins nettement différents repérés dans les demandes, qui mériteraient leur propre évolution (une phrase chacun). Vide le plus souvent."),
  toDig: z.boolean().describe("true si les messages ne donnent qu'une solution, sans permettre de comprendre le besoin."),
  questions: z.array(z.string()).describe("Si toDig : les questions à poser aux clients. Sinon vide."),
});

export type StoriesOutput = z.infer<typeof storiesOutputSchema>;

const PROMPT = `Tu es l'assistant du product owner d'un SaaS de gestion de projet. Une évolution vient d'être acceptée : rédige sa user story, au format de l'équipe.

Tu reçois l'évolution, les messages des clients qui l'ont demandée, la stratégie de l'entreprise, la liste des personas et des stories exemplaires de l'équipe.

- Rédige UNE seule user story : une évolution correspond à un besoin. Ne fais pas une story par persona.
- Déduis des messages qui a principalement le besoin (pas forcément l'auteur : une cheffe de projet peut écrire pour ses clients) et choisis ce persona dans la liste, avec son id. Si aucun ne correspond, donne un rôle précis avec personaId null, jamais « utilisateur » tout court.
- Format : « En tant que [persona], je veux pouvoir [need], afin de [benefit]. »
- need est un besoin métier, pas une solution : « envoyer l'avancement du projet à mon client », pas « exporter en PDF ». Les solutions proposées par les clients vont dans development.
- Critères d'acceptation : un comportement testable par critère. Pas deux critères qui ne diffèrent que par un détail : regroupe les variantes (« quand une tâche est assignée, terminée ou mentionne quelqu'un… »). Pense aux droits et à un cas d'erreur.
- Mesure du succès : des indicateurs produit, pas des tests, et aucune cible chiffrée inventée.
- Si certaines demandes expriment un besoin nettement différent (pas une variante), ne l'intègre pas : cite-le dans otherNeeds pour qu'il soit traité à part.
- Si les messages ne donnent qu'une solution sans qu'on comprenne le besoin, toDig = true avec les questions à poser aux clients.
- Imite le niveau de détail et le ton des stories exemplaires, pas leur contenu.
- Français, court et concret, aucun chiffre inventé : un chiffre ne vient que des messages.`;

function sectionsBlock(format: StoryFormat): string {
  const on = STORY_SECTIONS.filter((s) => format.sections[s]).map((s) => SECTION_LABELS[s]);
  const off = STORY_SECTIONS.filter((s) => !format.sections[s]).map((s) => SECTION_LABELS[s]);
  return [`Rubriques demandées par l'équipe : ${on.join(", ") || "aucune en plus de la story"}.`, off.length ? `Rubriques à laisser vides : ${off.join(", ")}.` : ""].filter(Boolean).join("\n");
}

const withSchema = (prompt: string, schemaInPrompt: boolean) =>
  schemaInPrompt ? `${prompt}\n\nRéponds uniquement avec un objet JSON valide qui respecte ce schéma JSON :\n${JSON.stringify(z.toJSONSchema(storiesOutputSchema))}` : prompt;

export function storiesSystemPrompt(format: StoryFormat = DEFAULT_STORY_FORMAT, schemaInPrompt = false): string {
  return withSchema(`${PROMPT}\n\n${sectionsBlock(format)}`, schemaInPrompt);
}

const REVIEW_PROMPT = `Tu es un product owner senior. Relis la user story ci-dessous, écrite par un assistant, et renvoie sa version corrigée complète (même format JSON).

Vérifie, et corrige ce qui ne va pas :
- Le persona est précis (un rôle de la liste, jamais « utilisateur » tout court) et c'est bien lui qui a le besoin.
- need est un besoin, pas une solution ; benefit dit la valeur métier sans répéter « afin de » ni commencer par « pour ».
- Chaque critère d'acceptation est testable et décrit un comportement différent : fusionne ceux qui ne diffèrent que par un détail, supprime les doublons. Les droits et au moins un cas d'erreur sont couverts. Trois à six critères.
- Le hors périmètre écarte ce qu'on pourrait croire inclus.
- La mesure du succès contient des indicateurs produit, pas des critères de test, sans cible chiffrée inventée.
- Aucun chiffre qui ne vienne pas des messages ; aucune promesse que les messages ne justifient pas.
- Le français est correct et le texte court.
Garde ce qui est juste tel quel : ne réécris pas pour réécrire. Respecte les rubriques demandées par l'équipe.`;

export function reviewSystemPrompt(format: StoryFormat = DEFAULT_STORY_FORMAT, schemaInPrompt = false): string {
  return withSchema(`${REVIEW_PROMPT}\n\n${sectionsBlock(format)}`, schemaInPrompt);
}

export interface StoriesInput {
  evolution: { title: string; problem: string; summary: string; module: string | null; feature: string | null };
  messages: { id: string; entreprise: string | null; texte: string }[];
  strategy: string;
  personas: { id: string; name: string; description: string }[];
}

type Usage = { inputTokens: number; outputTokens: number };

function contextBlocks(input: StoriesInput): string[] {
  return [
    `Évolution (JSON) :\n${JSON.stringify(input.evolution)}`,
    `Messages des clients (JSON) :\n${JSON.stringify(input.messages)}`,
    `Stratégie des six prochains mois :\n${input.strategy || "(non renseignée)"}`,
    `Personas (JSON) :\n${JSON.stringify(input.personas)}`,
  ];
}

export async function storiesWithLlm(input: StoriesInput, resolved: ResolvedModel, format: StoryFormat = DEFAULT_STORY_FORMAT): Promise<{ output: StoriesOutput; usage: Usage }> {
  const examples = format.examples.length
    ? `Stories exemplaires de l'équipe (format et niveau de détail à imiter, pas le contenu) :\n\n${format.examples.map((e, i) => `--- Exemple ${i + 1}${e.title ? ` : ${e.title}` : ""}\n${e.body}`).join("\n\n")}`
    : "";
  const { output, usage } = await trackLlm({ usage: "user_stories", model: resolved.label, metadata: { items: 1, examples: format.examples.length } }, () =>
    generateText({
      model: resolved.model,
      providerOptions: resolved.providerOptions,
      output: Output.object({ schema: storiesOutputSchema }),
      system: storiesSystemPrompt(format, resolved.schemaInPrompt),
      prompt: [...contextBlocks(input), examples].filter(Boolean).join("\n\n"),
      temperature: 0.4,
      // Retries (rate limits, server errors) are handled by trackLlm.
      maxRetries: 0,
    }),
  );
  return { output, usage: { inputTokens: usage.inputTokens ?? 0, outputTokens: usage.outputTokens ?? 0 } };
}

/** The proofreading: the draft and what it was written from, the corrected story back. */
export async function reviewStoryWithLlm(draft: StoriesOutput, input: StoriesInput, resolved: ResolvedModel, format: StoryFormat = DEFAULT_STORY_FORMAT): Promise<{ output: StoriesOutput; usage: Usage }> {
  const { output, usage } = await trackLlm({ usage: "user_stories_review", model: resolved.label, metadata: { items: 1 } }, () =>
    generateText({
      model: resolved.model,
      providerOptions: resolved.providerOptions,
      output: Output.object({ schema: storiesOutputSchema }),
      system: reviewSystemPrompt(format, resolved.schemaInPrompt),
      prompt: [...contextBlocks(input), `User story à relire (JSON) :\n${JSON.stringify(draft)}`].join("\n\n"),
      temperature: 0.2,
      maxRetries: 0,
    }),
  );
  return { output, usage: { inputTokens: usage.inputTokens ?? 0, outputTokens: usage.outputTokens ?? 0 } };
}
