import "server-only";
import { listPersonas } from "@/app/configuration/_lib/personas-store";
import { getModules } from "@/app/configuration/_lib/repository";
import { emailDomain, GENERIC_DOMAINS } from "@/app/configuration/_lib/strategy";
import { getStrategy } from "@/app/configuration/_lib/strategy-store";
import { listEvolutions } from "@/app/evolutions/_lib/store";
import { resolveModel, resolveStoryModel, type ResolvedModel } from "@/lib/llm";
import { cleanStories, heuristicStories } from "./plan";
import { getStoryFormat } from "@/app/agent/_lib/store";
import { reviewStoryWithLlm, storiesWithLlm, type StoriesInput } from "./story-llm";
import type { StoryFormat } from "./story-format";
import { claimJob, replaceStories, setJob } from "./store";

/*
 * The user story agent: per accepted evolution, one call writes the story in
 * the team's format, a second one proofreads it (if the team asked for it).
 * Runs when the evolution is accepted (after the response) or on demand.
 */

const MAX_MESSAGES = 15;
const MAX_CHARS = 1500;

/** The story model, then the default one if it fails (rate limit, format ignored…). */
async function callWithFallback(input: StoriesInput, format: StoryFormat) {
  const primary = resolveStoryModel();
  if (!primary) return null;
  const run = async (resolved: ResolvedModel) => {
    const draft = await storiesWithLlm(input, resolved, format);
    if (!format.review) return { ...draft, model: resolved.label };
    try {
      const reviewed = await reviewStoryWithLlm(draft.output, input, resolved, format);
      return {
        output: reviewed.output,
        usage: { inputTokens: draft.usage.inputTokens + reviewed.usage.inputTokens, outputTokens: draft.usage.outputTokens + reviewed.usage.outputTokens },
        model: `${resolved.label} (relue)`,
      };
    } catch (error) {
      // The draft is usable: better than nothing.
      console.warn("[user stories] relecture impossible, brouillon gardé", error);
      return { ...draft, model: resolved.label };
    }
  };
  try {
    return await run(primary);
  } catch (error) {
    const fallback = resolveModel();
    if (!fallback || fallback.label === primary.label) throw error;
    console.warn(`[user stories] ${primary.label} a échoué, nouvel essai avec ${fallback.label}`, error);
    return run(fallback);
  }
}

export async function writeStories(evolutionId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await claimJob(evolutionId))) return { ok: false, error: "L'agent rédige déjà ces stories." };
  try {
    const [evolution, { modules }, strategy, personas, format] = await Promise.all([
      listEvolutions().then((all) => all.find((e) => e.id === evolutionId)),
      getModules(),
      getStrategy(),
      listPersonas(),
      getStoryFormat(),
    ]);
    if (!evolution) throw new Error("Évolution introuvable");
    const name = (id: string | null) => (id ? (modules.find((m) => m.id === id)?.name ?? modules.flatMap((m) => m.features).find((f) => f.id === id)?.name ?? null) : null);
    const input: StoriesInput = {
      evolution: { title: evolution.title, problem: evolution.problem, summary: evolution.summary, module: name(evolution.moduleId), feature: name(evolution.featureId) },
      // The company (email domain) helps guess who has the need; the email itself is not sent.
      messages: [...evolution.sources]
        .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))
        .slice(0, MAX_MESSAGES)
        .map((s) => {
          const domain = emailDomain(s.authorEmail);
          return { id: s.feedbackId, entreprise: domain && !GENERIC_DOMAINS.has(domain) ? domain : null, texte: [s.subject, s.body].filter(Boolean).join("\n").slice(0, MAX_CHARS) };
        }),
      strategy: strategy.strategy,
      personas: personas.map((p) => ({ id: p.id, name: p.name, description: p.description })),
    };

    const llm = await callWithFallback(input, format);
    const stories = cleanStories(llm?.output ?? heuristicStories(evolution, personas), { personas, effortWeeks: evolution.rice.effort, format });
    if (stories.length === 0) throw new Error("Aucune story exploitable");
    await replaceStories(evolutionId, stories, llm?.model ?? "règles (sans LLM)");
    await setJob(evolutionId, "ready");
    console.log(`[user stories] ${evolution.title} · ${llm?.model ?? "règles"} · ${stories.length} stories · tokens ${llm?.usage.inputTokens ?? 0}+${llm?.usage.outputTokens ?? 0}`);
    return { ok: true };
  } catch (error) {
    console.error("[user stories] writing failed", error);
    const message = "La rédaction a échoué. Réessayez.";
    await setJob(evolutionId, "failed", message).catch(() => {});
    return { ok: false, error: message };
  }
}
