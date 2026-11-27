import { z } from "zod";

/*
 * What the LLM must return. Every field is required (nullable rather than
 * optional) and there are no min/max constraints, so the schema is accepted by
 * strict structured outputs (Groq, Mistral). Bounds such as criticity 1–10 are
 * enforced in code, in apply-agent-changes.ts.
 */

const criticity = z
  .number()
  .nullable()
  .describe("Entier de 1 (faible) à 10 (critique). null si le product owner n'en parle pas et qu'on ne peut pas la déduire.");

export const agentFeatureSchema = z.object({
  name: z.string().describe("Nom court de la fonctionnalité, en français, avec une majuscule (ex. « Remboursements partiels »)."),
  description: z.string().describe("Une phrase qui décrit la fonctionnalité, en français. Chaîne vide si rien n'est dit."),
  criticity,
});

export const agentChangeSchema = z.object({
  action: z
    .enum(["create_module", "update_module"])
    .describe("create_module pour un module qui n'existe pas encore, update_module pour compléter un module existant."),
  existingModuleId: z
    .string()
    .nullable()
    .describe("Pour update_module : l'id exact du module existant, pris dans la liste fournie. null pour create_module."),
  moduleName: z.string().describe("Titre court du module, en français (ex. « Facturation »). Pour update_module, le nom du module existant."),
  moduleDescription: z
    .string()
    .nullable()
    .describe("Description du module en une ou deux phrases, en français. Pour update_module : null pour garder la description actuelle."),
  moduleCriticity: criticity,
  features: z
    .array(agentFeatureSchema)
    .describe("Les fonctionnalités explicitement mentionnées. Tableau vide si aucune. N'invente pas de fonctionnalités."),
});

export const agentOutputSchema = z.object({
  changes: z
    .array(agentChangeSchema)
    .describe("Une entrée par module créé ou complété (5 au maximum). Tableau vide si le message ne décrit aucun travail sur le produit."),
  reply: z
    .string()
    .describe("Réponse courte au product owner, en français : ce qui a été pré-rempli, ou une question si le message est trop vague."),
});

export type AgentChange = z.infer<typeof agentChangeSchema>;
export type AgentOutput = z.infer<typeof agentOutputSchema>;

/** Validates what the browser sends to the agent action. */
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const featureInput = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  criticity: z.coerce.number(),
  lastUpdateDate: isoDate,
});
export const agentInputSchema = z.object({
  transcript: z.string().trim().min(1).max(4000),
  today: isoDate,
  modules: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        description: z.string(),
        criticity: z.coerce.number(),
        lastUpdateDate: isoDate,
        features: z.array(featureInput).max(200),
      }),
    )
    .max(200),
});
