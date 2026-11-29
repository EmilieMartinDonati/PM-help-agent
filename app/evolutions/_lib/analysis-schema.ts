import { z } from "zod";
import type { Clarity, RequestSignals } from "./rice-signals";

/*
 * The analysis makes two LLM calls per batch of feature requests:
 * 1. the grouping (which requests express the same need, and how sure the model is);
 * 2. the RICE signals of each group found by the first call.
 * Required and nullable fields, no min/max: strict structured outputs accept
 * them. Ids, scales and the product owner's edits are enforced in code
 * (analysis-plan.ts). The LLM gives signals, not the impact or the confidence:
 * the code computes them (rice-signals.ts).
 */

/* ---------- 1. Grouping ---------- */

export const groupSchema = z.object({
  existingEvolutionId: z
    .string()
    .nullable()
    .describe("L'id d'une évolution existante qui exprime le même besoin, ou null pour en créer une nouvelle."),
  title: z.string().describe("Titre court du besoin, en français (ex. « Export des rapports en Excel et PDF »)."),
  problem: z.string().describe("Le problème des clients en une phrase, sans proposer de solution."),
  summary: z.string().describe("Résumé synthétique de ce que les clients demandent, en une ou deux phrases."),
  kind: z
    .enum(["new_feature", "improvement", "already_exists"])
    .describe("new_feature : rien de tel n'existe ; improvement : améliore une fonctionnalité du catalogue ; already_exists : le catalogue couvre déjà la demande."),
  moduleId: z.string().nullable().describe("Id du module concerné, pris dans le catalogue, ou null."),
  featureId: z.string().nullable().describe("Id de la fonctionnalité améliorée ou qui existe déjà, ou null."),
  confidence: z
    .enum(["high", "medium", "low"])
    .describe("Confiance dans le regroupement : high, les demandes disent clairement la même chose ; medium, besoins voisins regroupés par jugement ; low, regroupement incertain, à vérifier par le PO."),
  differences: z
    .string()
    .nullable()
    .describe("Les différences entre les demandes regroupées (périmètre, format, public…), en une phrase ; null si elles disent la même chose ou s'il n'y en a qu'une."),
  sources: z
    .array(
      z.object({
        feedbackId: z.string().describe("Id du feedback, recopié exactement."),
        quote: z.string().describe("L'extrait du feedback qui exprime ce besoin, mot pour mot, court."),
      }),
    )
    .describe("Les feedbacks de ce lot qui expriment ce besoin."),
});

export const groupingOutputSchema = z.object({
  groups: z.array(groupSchema).describe("Les évolutions concernées par ce lot : nouvelles, ou existantes qui reçoivent de nouvelles demandes."),
});

export type Group = z.infer<typeof groupSchema>;
export type GroupingConfidence = Group["confidence"];

/* ---------- 2. RICE signals ---------- */

export const riceEstimateSchema = z.object({
  ref: z.string().describe("La référence du besoin (g1, g2…), recopiée exactement."),
  requests: z
    .array(
      z.object({
        feedbackId: z.string().describe("L'id de la demande, recopié exactement."),
        clarity: z
          .enum(["explicit", "partial", "solution_only"])
          .describe("explicit : le client dit clairement son besoin ; partial : il faut en partie le déduire ; solution_only : il ne donne qu'une solution (« ajoutez un bouton… »)."),
        severity: z
          .enum(["blocking", "costly_workaround", "light_workaround", "comfort", "unknown"])
          .describe(
            "Gravité. blocking : sans ça, le client ne peut pas faire sa tâche ; costly_workaround : il y arrive, mais en refaisant à la main, en ressaisissant, avec un autre outil ou un tableau à côté ; light_workaround : un détour mineur ; comfort : ce serait plus agréable, rien ne l'empêche aujourd'hui ; unknown : le message ne dit rien de la gêne (une simple question « est-ce prévu ? »).",
          ),
        workaroundCost: z
          .enum(["none", "minutes", "hours_weekly", "external_or_errors"])
          .describe("Coût du contournement d'après le message. none : aucun contournement décrit ; minutes : quelques minutes de temps en temps ; hours_weekly : des heures, ou un travail manuel répété chaque semaine ; external_or_errors : il faut un autre outil, ou le contournement provoque des erreurs."),
        frequency: z
          .enum(["daily", "weekly", "monthly", "occasional", "unknown"])
          .describe("À quelle fréquence le client rencontre ce besoin : chaque jour, chaque semaine, chaque mois, occasionnellement ; unknown si le message ne l'indique pas."),
        audience: z
          .enum(["person", "role", "team", "organization", "unknown"])
          .describe("Qui est concerné chez le client : une personne, un rôle (ex. les chefs de projet), une équipe, toute l'organisation ; unknown si le message ne le dit pas."),
        businessStakes: z
          .enum(["none", "long_wait", "churn_risk", "deal_blocked"])
          .describe("Enjeu commercial exprimé. none : aucun ; long_wait : le client attend depuis longtemps (« ça fait six mois ») ; churn_risk : il menace de partir ou cite un concurrent ; deal_blocked : un contrat ou un achat en dépend."),
      }),
    )
    .describe("Chaque nouvelle demande jugée seule, sans tenir compte des autres : une entrée par demande fournie. Le code fait la synthèse."),
  agreement: z.enum(["same", "similar", "mixed"]).describe("Les demandes disent-elles la même chose (same), des choses voisines (similar) ou différentes (mixed) ?"),
  overallImpact: z
    .enum(["minimal", "low", "medium", "high", "massive"])
    .describe("Ton propre jugement global de la gêne pour les clients, toutes demandes confondues : minimal, low, medium, high, massive. Sans criticité, stratégie ni effort. Sert de contrôle, n'entre pas dans le calcul."),
  effortSize: z
    .enum(["XS", "S", "M", "L", "XL"])
    .describe("Effort de développement estimé : XS quelques jours, S 1 semaine, M 2 semaines, L 1 mois, XL 2 mois ou plus."),
  rationale: z.string().describe("Une ou deux phrases qui justifient ces réponses et l'effort, en citant ce que disent les clients."),
});

export const riceOutputSchema = z.object({
  estimates: z.array(riceEstimateSchema).describe("Une estimation par besoin fourni."),
});

export type RiceEstimate = z.infer<typeof riceEstimateSchema>;
export type ImpactLevel = RiceEstimate["overallImpact"];

/** The LLM's overall impact on IMPACT_SCALE (0.25 · 0.5 · 1 · 2 · 3). */
export const IMPACT_OF_LEVEL: Record<ImpactLevel, number> = { minimal: 0.25, low: 0.5, medium: 1, high: 2, massive: 3 };

/* ---------- What the plan receives: a group and its RICE signals ---------- */

/** A source with the clarity of its request (null or missing = the RICE call gave none). */
export type AnalysisSource = Group["sources"][number] & { clarity?: Clarity | null; signals?: RequestSignals | null };

export type AnalysisEvolution = Omit<Group, "confidence" | "differences" | "sources"> &
  Omit<RiceEstimate, "ref" | "requests"> & {
    sources: AnalysisSource[];
    groupingConfidence: GroupingConfidence;
    groupingDifferences: string | null;
  };
