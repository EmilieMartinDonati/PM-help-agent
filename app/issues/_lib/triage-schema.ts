import { z } from "zod";

/*
 * What the triage LLM returns for a batch of feedbacks. Every field is
 * required (nullable rather than optional) and there are no min/max
 * constraints, so strict structured outputs accept the schema. Validation
 * against the catalog and the "critical" decision happen in code
 * (triage-rules.ts).
 */
export const triageResultSchema = z.object({
  feedbackId: z.string().describe("L'id du feedback, recopié exactement."),
  isBug: z.boolean().describe("true si le message signale un dysfonctionnement actuel du produit (erreur, plantage, comportement incorrect)."),
  bugSummary: z
    .string()
    .nullable()
    .describe("Si isBug : une phrase courte qui décrit le bug, en français (ex. « Page blanche à l'ouverture d'un projet »). Sinon null."),
  moduleId: z.string().nullable().describe("Si isBug : l'id du module concerné, pris dans le catalogue. Sinon null."),
  featureId: z
    .string()
    .nullable()
    .describe("Si isBug : l'id de la fonctionnalité concernée, prise dans le catalogue, ou null si aucune ne correspond clairement."),
  isBlocking: z
    .boolean()
    .nullable()
    .describe("Si isBug : true si des utilisateurs ne peuvent plus travailler (page blanche, connexion ou paiement impossible, perte de données). Sinon null."),
  isFeatureRequest: z.boolean().describe("true si le message demande une fonctionnalité nouvelle ou une amélioration."),
  isUsageQuestion: z
    .boolean()
    .describe("true si le message pose une question d'utilisation : comment faire quelque chose, où trouver quelque chose, une question sur le compte ou l'abonnement."),
  isOpinion: z
    .boolean()
    .describe("true si le message donne un avis général sur le produit ou le service : satisfaction, compliment, déception, prix, qualité du support."),
  churnRisk: z
    .boolean()
    .describe("true si le client dit ou laisse clairement entendre qu'il pourrait partir : résilier, ne pas renouveler, changer d'outil, en faire une condition pour rester."),
  churnSignal: z
    .string()
    .nullable()
    .describe("Si churnRisk : les mots du message qui le montrent, recopiés tels quels (une phrase au plus). Sinon null."),
});

export const triageOutputSchema = z.object({
  results: z.array(triageResultSchema).describe("Un résultat par feedback reçu, dans le même ordre."),
});

export type TriageResult = z.infer<typeof triageResultSchema>;
