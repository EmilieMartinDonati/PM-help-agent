import { z } from "zod";

/*
 * What the analysis LLM returns for a batch of feature requests. Required and
 * nullable fields, no min/max: strict structured outputs accept it. Ids,
 * scales and the product owner's edits are enforced in code (analysis-plan.ts).
 * The LLM gives signals, not the impact or the confidence: the code computes
 * them (rice-signals.ts).
 */
export const analysisEvolutionSchema = z.object({
  existingEvolutionId: z
    .string()
    .nullable()
    .describe("L'id d'une évolution existante qui exprime le même besoin, ou null pour en créer une nouvelle."),
  title: z.string().describe("Titre court du besoin, en français (ex. « Export des rapports en Excel et PDF »)."),
  problem: z.string().describe("Le problème des clients en une phrase, sans proposer de solution."),
  summary: z.string().describe("Ce que les clients demandent concrètement, en une ou deux phrases."),
  kind: z
    .enum(["new_feature", "improvement", "already_exists"])
    .describe("new_feature : rien de tel n'existe ; improvement : améliore une fonctionnalité du catalogue ; already_exists : le catalogue couvre déjà la demande."),
  moduleId: z.string().nullable().describe("Id du module concerné, pris dans le catalogue, ou null."),
  featureId: z.string().nullable().describe("Id de la fonctionnalité améliorée ou qui existe déjà, ou null."),
  blocking: z
    .enum(["blocking", "workaround", "comfort"])
    .describe("blocking : sans ça, les clients ne peuvent pas faire une tâche ; workaround : ils y arrivent avec un contournement pénible (à la main, autre outil) ; comfort : ce serait plus agréable."),
  frequency: z.enum(["daily", "weekly", "occasional"]).describe("À quelle fréquence les clients rencontrent ce besoin d'après les messages : chaque jour, chaque semaine, ou occasionnellement."),
  breadth: z.enum(["team", "individual"]).describe("team : toute l'équipe du client est concernée ; individual : une seule personne ou un seul rôle."),
  clarity: z
    .enum(["explicit", "partial", "solution_only"])
    .describe("explicit : les clients disent clairement leur besoin ; partial : il faut en partie le déduire ; solution_only : ils ne donnent qu'une solution (« ajoutez un bouton… »)."),
  agreement: z.enum(["same", "similar", "mixed"]).describe("Les demandes regroupées disent-elles la même chose (same), des choses voisines (similar) ou différentes (mixed) ?"),
  effortSize: z
    .enum(["XS", "S", "M", "L", "XL"])
    .describe("Effort de développement estimé : XS quelques jours, S 1 semaine, M 2 semaines, L 1 mois, XL 2 mois ou plus."),
  rationale: z.string().describe("Une ou deux phrases qui justifient ces réponses et l'effort, en citant ce que disent les clients."),
  sources: z
    .array(
      z.object({
        feedbackId: z.string().describe("Id du feedback, recopié exactement."),
        quote: z.string().describe("L'extrait du feedback qui exprime ce besoin, mot pour mot, court."),
      }),
    )
    .describe("Les feedbacks de ce lot qui expriment ce besoin."),
});

export const analysisOutputSchema = z.object({
  evolutions: z.array(analysisEvolutionSchema).describe("Les évolutions concernées par ce lot : nouvelles ou existantes complétées."),
});

export type AnalysisOutput = z.infer<typeof analysisOutputSchema>;
export type AnalysisEvolution = z.infer<typeof analysisEvolutionSchema>;
