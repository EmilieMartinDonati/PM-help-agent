"use server";

import { mockConfigurationAgent, type AgentResult } from "./_lib/agent";
import { agentInputSchema } from "./_lib/agent-schema";
import { isLlmConfigured, runLlmAgent } from "./_lib/llm-agent";

/**
 * Runs the Configuration agent on what the product owner said.
 *
 * TODO once sign-in exists: check the user here, so nobody else can spend the
 * LLM quota through this endpoint.
 */
export async function runConfigurationAgent(input: unknown): Promise<AgentResult> {
  const parsed = agentInputSchema.safeParse(input);
  if (!parsed.success) {
    return { modules: [], changedPaths: [], reply: "Message invalide ou trop long (4 000 caractères maximum)." };
  }

  if (!isLlmConfigured()) {
    const result = await mockConfigurationAgent(parsed.data);
    return { ...result, reply: `(Agent simulé : ajoutez GROQ_API_KEY dans .env.local pour utiliser le vrai modèle.)\n\n${result.reply}` };
  }
  return runLlmAgent(parsed.data);
}
