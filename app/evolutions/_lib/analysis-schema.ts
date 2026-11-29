import { z } from "zod";
import type { Clarity, RequestSignals } from "./rice-signals";

/*
 * Three LLM calls for the feature requests:
 * 1. the grouping (which requests express the same need, and how sure the
 *    model is), shared with the other natures (app/topics/_lib/grouping-schema.ts);
 * 2. the RICE signals of each group, at the estimation;
 * 3. the effort size of each group, at the estimation, on its own model.
 * Required and nullable fields, no min/max: strict structured outputs accept
 * them. Ids, scales and the product owner's edits are enforced in code
 * (analysis-plan.ts). The LLM gives signals, not the impact or the confidence:
 * the code computes them (rice-signals.ts).
 */

/* ---------- 1. Grouping ---------- */

/*
 * One group of requests, as the grouping call returns it. The call and its
 * schema are shared with the other natures (app/topics/_lib/grouping-*.ts,
 * nature "request"); analysis-llm.ts maps its answer to this shape.
 */
export interface Group {
  /** An existing evolution expressing the same need, or null to create one. */
  existingEvolutionId: string | null;
  title: string;
  problem: string;
  summary: string;
  kind: "new_feature" | "improvement" | "already_exists";
  moduleId: string | null;
  featureId: string | null;
  confidence: "high" | "medium" | "low";
  differences: string | null;
  sources: { feedbackId: string; quote: string }[];
}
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
  rationale: z.string().describe("Une ou deux phrases qui justifient ces réponses, en citant ce que disent les clients."),
});

export const riceOutputSchema = z.object({
  estimates: z.array(riceEstimateSchema).describe("Une estimation par besoin fourni."),
});

export type RiceEstimate = z.infer<typeof riceEstimateSchema>;

/* ---------- 3. Effort ---------- */

export const EFFORT_SIZE_VALUES = ["XS", "S", "M", "L", "XL"] as const;

export const effortEstimateSchema = z.object({
  ref: z.string().describe("La référence du besoin (g1, g2…), recopiée exactement."),
  reasoning: z
    .string()
    .describe("En une ou deux phrases, ce qu'il faut construire (écrans, données, intégrations, plateformes) et ce qui pèse le plus. À écrire avant de choisir la taille."),
  effortSize: z
    .enum(EFFORT_SIZE_VALUES)
    .describe("Effort de développement estimé : XS quelques jours, S 1 semaine, M 2 semaines, L 1 mois, XL 2 mois ou plus."),
});

export const effortOutputSchema = z.object({
  estimates: z.array(effortEstimateSchema).describe("Une estimation par besoin fourni."),
});

export type EffortEstimate = z.infer<typeof effortEstimateSchema>;
export type ImpactLevel = RiceEstimate["overallImpact"];

/** The LLM's overall impact on IMPACT_SCALE (0.25 · 0.5 · 1 · 2 · 3). */
export const IMPACT_OF_LEVEL: Record<ImpactLevel, number> = { minimal: 0.25, low: 0.5, medium: 1, high: 2, massive: 3 };

/* ---------- What the plan receives: a group and its RICE signals ---------- */

/** A source with the clarity of its request (null or missing = the RICE call gave none). */
export type AnalysisSource = Group["sources"][number] & { clarity?: Clarity | null; signals?: RequestSignals | null };

export type AnalysisEvolution = Omit<Group, "confidence" | "differences" | "sources"> &
  Omit<RiceEstimate, "ref" | "requests"> & {
    /** From the effort call (M when it skipped the group). */
    effortSize: EffortEstimate["effortSize"];
    sources: AnalysisSource[];
    groupingConfidence: GroupingConfidence;
    groupingDifferences: string | null;
  };
