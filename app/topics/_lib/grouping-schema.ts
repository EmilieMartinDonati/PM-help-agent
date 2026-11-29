import { z } from "zod";
import type { GroupingNature } from "./types";

/*
 * What the grouping LLM returns for a batch of feedbacks of one nature, the
 * feature requests included (they also get a kind). One schema for all:
 * every field is required (nullable rather than optional) for strict
 * structured outputs. The code checks the ids and computes everything else
 * (counts, dates, criticality, churn): grouping-plan.ts, and analysis-plan.ts
 * for the requests.
 */

const sourceSchema = z.object({
  feedbackId: z.string().describe("Id du feedback, recopié exactement."),
  quote: z.string().describe("L'extrait du feedback qui concerne ce sujet, mot pour mot, court."),
});

const opinionSourceSchema = sourceSchema.extend({
  tone: z.enum(["positive", "negative", "mixed"]).describe("Le ton du feedback sur ce thème : positive, negative, ou mixed s'il dit du bien et du mal."),
});

const PROBLEM: Record<GroupingNature, string> = {
  bug: "Le symptôme, en une phrase (ce qui ne marche pas, où).",
  usage: "La question posée, en une phrase.",
  opinion: "Le thème de l'avis, en une phrase (ex. « Le rapport qualité-prix de l'abonnement »).",
  request: "Le problème des clients en une phrase, sans proposer de solution.",
};

const base = (nature: GroupingNature) =>
  z.object({
    existingTopicId: z.string().nullable().describe("L'id d'un sujet existant qui parle de la même chose, ou null pour en créer un."),
    title: z.string().describe("Titre court du sujet, en français."),
    problem: z.string().describe(PROBLEM[nature]),
    summary: z.string().describe("Ce que disent les clients sur ce sujet, en une ou deux phrases."),
    moduleId: z.string().nullable().describe("Id du module concerné, pris dans le catalogue, ou null."),
    featureId: z.string().nullable().describe("Id de la fonctionnalité concernée, prise dans le catalogue, ou null."),
    confidence: z
      .enum(["high", "medium", "low"])
      .describe("Confiance dans le regroupement : high, les feedbacks parlent clairement de la même chose ; medium, par jugement ; low, à vérifier."),
    differences: z.string().nullable().describe("Ce qui diffère entre les feedbacks regroupés, en une phrase ; null s'ils disent la même chose ou s'il n'y en a qu'un."),
  });

export const topicGroupSchemas = {
  bug: base("bug").extend({ sources: z.array(sourceSchema).describe("Les feedbacks de ce lot qui signalent ce bug.") }),
  usage: base("usage").extend({ sources: z.array(sourceSchema).describe("Les feedbacks de ce lot qui posent cette question.") }),
  opinion: base("opinion").extend({ sources: z.array(opinionSourceSchema).describe("Les feedbacks de ce lot qui parlent de ce thème.") }),
  request: base("request").extend({
    kind: z
      .enum(["new_feature", "improvement", "already_exists"])
      .describe("new_feature : rien de tel n'existe ; improvement : améliore une fonctionnalité du catalogue ; already_exists : le catalogue couvre déjà la demande."),
    sources: z.array(sourceSchema).describe("Les feedbacks de ce lot qui expriment ce besoin."),
  }),
};

export function topicGroupingOutputSchema<N extends GroupingNature>(nature: N) {
  return z.object({
    groups: z.array(topicGroupSchemas[nature]).describe("Les sujets concernés par ce lot : nouveaux, ou existants qui reçoivent de nouveaux feedbacks."),
  });
}

/** One group, whatever the nature (tone for opinions, kind for requests). */
export interface TopicGroup {
  kind?: "new_feature" | "improvement" | "already_exists";
  existingTopicId: string | null;
  title: string;
  problem: string;
  summary: string;
  moduleId: string | null;
  featureId: string | null;
  confidence: "high" | "medium" | "low";
  differences: string | null;
  sources: { feedbackId: string; quote: string; tone?: "positive" | "negative" | "mixed" }[];
}
