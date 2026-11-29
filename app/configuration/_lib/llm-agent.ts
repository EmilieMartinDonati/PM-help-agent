import "server-only";
import { generateText, NoObjectGeneratedError, Output } from "ai";
import { trackLlm } from "@/lib/llm-usage";
import { isLlmConfigured, resolveModel } from "@/lib/llm";
import { z } from "zod";
import type { AgentInput, AgentResult } from "./agent";
import { agentOutputSchema } from "./agent-schema";
import { applyAgentChanges } from "./apply-agent-changes";

const SYSTEM_PROMPT = `Tu es un assistant qui aide un product owner à tenir à jour la liste des modules et fonctionnalités de son SaaS, une plateforme de gestion de projet (projets, tâches, vues Kanban et Gantt, collaboration, équipes et permissions, suivi du temps, rapports, intégrations, abonnement…).

Le product owner te dicte à l'oral, en français, ce que son équipe a livré récemment. Le texte vient d'une reconnaissance vocale : il peut manquer de ponctuation ou contenir des fautes.

À partir de ce message :
- Si un module mentionné existe déjà dans la liste fournie (même avec un nom un peu différent, au singulier ou au pluriel), utilise update_module avec son id exact.
- Sinon, utilise create_module avec un titre court et une description claire en une ou deux phrases.
- Liste uniquement les fonctionnalités réellement mentionnées, avec un nom court et une phrase de description. N'en invente pas.
- Criticité, entier de 1 à 10 : reprends celle qui est dite. Sinon déduis-la seulement si c'est évident (paiements, sécurité, conformité ≈ 8 à 10 ; confort, export, cosmétique ≈ 2 à 4), sinon null.
- Si le message ne parle d'aucun travail sur le produit, renvoie changes vide et pose une question dans reply.
- reply : deux phrases maximum, en français, en vouvoyant.`;

export { isLlmConfigured };

export async function runLlmAgent({ transcript, modules, today }: AgentInput): Promise<AgentResult> {
  const resolved = resolveModel();
  if (!resolved) throw new Error("No LLM configured (GROQ_API_KEY or MISTRAL_API_KEY).");

  // Only what the model needs to recognise existing modules and features.
  const catalog = modules.map((m) => ({ id: m.id, name: m.name, features: m.features.map((f) => f.name) }));
  const system = resolved.schemaInPrompt
    ? `${SYSTEM_PROMPT}\n\nRéponds uniquement avec un objet JSON valide qui respecte ce schéma JSON :\n${JSON.stringify(z.toJSONSchema(agentOutputSchema))}`
    : SYSTEM_PROMPT;

  try {
    const { output } = await trackLlm({ usage: "configuration", model: resolved.label, metadata: { items: 1 } }, () =>
      generateText({
        model: resolved.model,
        providerOptions: resolved.providerOptions,
        output: Output.object({ schema: agentOutputSchema }),
        system,
        prompt: `Modules existants (JSON) :\n${JSON.stringify(catalog)}\n\nMessage du product owner :\n"""${transcript}"""`,
        temperature: 0.2,
        // Retries (rate limits, server errors) are handled by trackLlm.
      maxRetries: 0,
      }),
    );

    const { modules: nextModules, changedPaths } = applyAgentChanges(modules, output.changes, today);
    return { modules: nextModules, changedPaths, reply: output.reply };
  } catch (error) {
    console.error("[configuration agent]", error);
    const reply = NoObjectGeneratedError.isInstance(error)
      ? "Je n'ai pas réussi à interpréter votre message. Pouvez-vous le reformuler ?"
      : "L'agent est indisponible pour le moment. Réessayez dans un instant.";
    return { modules, changedPaths: [], reply };
  }
}
