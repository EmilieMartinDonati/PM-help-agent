import { generateText, Output } from "ai";
import { z } from "zod";
import type { Module } from "@/app/configuration/_lib/types";
import type { ResolvedModel } from "@/lib/llm";
import { trackLlm } from "@/lib/llm-usage";
import { topicGroupingOutputSchema, type TopicGroup } from "./grouping-schema";
import type { GroupingInput, GroupingNature, TopicBrief } from "./types";

/*
 * Groups a batch of feedbacks of one nature into topics, new or existing.
 * Same call for the four natures (requests: app/evolutions/_lib/analysis-llm.ts);
 * only "what is the same thing" changes.
 * Not server-only so the tests and evals can run it.
 */

export const TOPIC_BATCH_SIZE = 20;
const MAX_CHARS_PER_FEEDBACK = 1200;
/** Existing topics sent to the model: the most recently active ones (topics/_lib/store.ts; requests: every evolution). */
export const MAX_EXISTING_TOPICS = 60;

const COMMON = `Tu aides le product owner d'un SaaS de gestion de projet à regrouper les retours de ses clients en sujets.
- Rattache un feedback à un sujet existant (existingTopicId) dès qu'il parle de la même chose, même formulé autrement ; sinon crée un sujet (existingTopicId null). Plusieurs feedbacks du lot peuvent former un même nouveau sujet.
- Chaque feedback reçu va dans au moins un sujet. Un feedback qui parle de deux choses distinctes peut aller dans deux sujets : cite alors l'extrait qui correspond à chacun.
- moduleId et featureId sont pris dans le catalogue, ou null.
- summary : un résumé synthétique de ce que disent les clients, pas une liste des messages.
- confidence : ta confiance dans le regroupement lui-même. Dans le doute, mets low : le PO vérifiera.
- Titres, problèmes et résumés en français, courts et concrets. Recopie exactement les ids des feedbacks et des sujets existants.`;

const SAME: Record<GroupingNature, string> = {
  bug: `Ici, ce sont des signalements de bugs. Même sujet = le même dysfonctionnement : même symptôme sur la même fonctionnalité (« page blanche à l'ouverture d'un projet »). Deux bugs différents d'une même fonctionnalité sont deux sujets. Le résumé du bug fait au tri (resumeBug) aide, le message fait foi.`,
  usage: `Ici, ce sont des questions d'utilisation. Même sujet = la même question, même formulée autrement (« comment inviter un client externe sur un seul projet »). Le titre est la question.`,
  opinion: `Ici, ce sont des avis généraux sur le produit ou le service. Même sujet = le même thème (prix, support, facilité de prise en main, performance, fiabilité, une vue ou un module en particulier). Le titre nomme le thème, pas un avis (« Rapport qualité-prix », pas « Trop cher »). Un même avis peut toucher plusieurs thèmes. Pour chaque feedback, donne son ton sur ce thème (tone).`,
  request: `Ici, ce sont des demandes de fonctionnalités, regroupées en « évolutions ». Même sujet = le même besoin, même formulé différemment (« export Excel » et « sortir les rapports en .xlsx » vont ensemble).
- Ignore les parties qui signalent un bug : seules les demandes de fonctionnalités comptent.
- moduleId : le module du catalogue concerné, y compris pour une nouvelle fonctionnalité (des tâches récurrentes relèvent du module des tâches) ; null seulement si aucun module ne s'en approche.
- kind : already_exists si une fonctionnalité du catalogue couvre déjà la demande (donne son featureId) ; improvement si la demande améliore une fonctionnalité du catalogue (donne son featureId) ; sinon new_feature.
- Tu ne juges ni l'impact, ni l'effort, ni la priorité : un autre appel s'en charge.`,
};

export function topicGroupingSystemPrompt(nature: GroupingNature, instructions = "", schemaInPrompt = false): string {
  return [
    COMMON,
    SAME[nature],
    instructions,
    schemaInPrompt ? `Réponds uniquement avec un objet JSON valide qui respecte ce schéma JSON :\n${JSON.stringify(z.toJSONSchema(topicGroupingOutputSchema(nature)))}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Requests: with the feature descriptions, to tell "already exists" from "improvement". */
function catalogOf(modules: Module[], withDescriptions: boolean) {
  return modules.map((m) => ({
    id: m.id,
    name: m.name,
    features: m.features.map((f) => (withDescriptions ? { id: f.id, name: f.name, description: f.description } : { id: f.id, name: f.name })),
  }));
}

export async function groupTopicsWithLlm(
  nature: GroupingNature,
  feedbacks: GroupingInput[],
  existing: TopicBrief[],
  modules: Module[],
  resolved: ResolvedModel,
  instructions = "",
): Promise<{ groups: TopicGroup[]; usage: { inputTokens: number; outputTokens: number } }> {
  const items = feedbacks.map((f) => ({
    id: f.id,
    canal: f.source,
    sujet: f.subject,
    texte: f.body.slice(0, MAX_CHARS_PER_FEEDBACK),
    ...(nature === "bug" ? { resumeBug: f.bugSummary, moduleId: f.moduleId, featureId: f.featureId } : {}),
    ...(nature === "opinion" && f.rating !== null ? { note: f.rating } : {}),
  }));
  const { output, usage } = await trackLlm({ usage: "grouping", model: resolved.label, metadata: { nature, items: feedbacks.length } }, () =>
    generateText({
      model: resolved.model,
      providerOptions: resolved.providerOptions,
      output: Output.object({ schema: topicGroupingOutputSchema(nature) }),
      system: topicGroupingSystemPrompt(nature, instructions, resolved.schemaInPrompt),
      prompt: [
        `Catalogue des modules et fonctionnalités (JSON) :\n${JSON.stringify(catalogOf(modules, nature === "request"))}`,
        `Sujets existants (JSON) :\n${JSON.stringify(existing)}`,
        `Feedbacks à regrouper (JSON) :\n${JSON.stringify(items)}`,
      ].join("\n\n"),
      temperature: 0.2,
      // Retries (rate limits, server errors) are handled by trackLlm.
      maxRetries: 0,
    }),
  );
  return { groups: output.groups as TopicGroup[], usage: { inputTokens: usage.inputTokens ?? 0, outputTokens: usage.outputTokens ?? 0 } };
}
