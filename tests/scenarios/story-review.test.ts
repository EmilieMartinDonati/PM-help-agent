import { describe, expect, it, vi } from "vitest";
import { MockLanguageModelV4 } from "ai/test";

// The stores are server-only; without Supabase keys they run in memory.
vi.mock("server-only", () => ({}));

const prompts: string[] = [];
const answer = (criteria: string[]) => ({
  story: {
    personaId: null,
    personaName: "Cheffe de projet",
    need: "suivre dans Slack ce qui bouge sur mes projets",
    benefit: "pour réagir sans ouvrir l'outil",
    context: "Des équipes vivent dans Slack et ratent les changements",
    development: "une intégration Slack par projet",
    inScope: ["assignations, mentions, tâches terminées"],
    outOfScope: ["réponses depuis Slack"],
    acceptanceCriteria: criteria,
    nonFunctional: ["la connexion se révoque depuis les paramètres du projet"],
    successMetrics: ["part des projets connectés à Slack"],
    openQuestions: [],
  },
  otherNeeds: [],
  toDig: false,
  questions: [],
});
let call = 0;
const model = new MockLanguageModelV4({
  doGenerate: async (options) => {
    prompts.push(JSON.stringify(options.prompt));
    call++;
    // The draft repeats itself; the proofreading merges the criteria.
    const text = JSON.stringify(
      call === 1
        ? answer(["Étant donné un canal configuré, quand une tâche est terminée, alors un message est publié", "Étant donné un canal configuré, quand une tâche est assignée, alors un message est publié"])
        : answer(["Étant donné un canal configuré, quand une tâche est assignée, terminée ou mentionne quelqu'un, alors un message est publié", "Étant donné une connexion Slack révoquée, quand un événement survient, alors l'admin du projet est prévenu"]),
    );
    return { content: [{ type: "text", text }], finishReason: { unified: "stop", raw: "stop" }, usage: { inputTokens: { total: 100, noCache: 100, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 10, text: 10, reasoning: 0 } }, warnings: [] };
  },
});

vi.mock("@/lib/llm", async (original) => ({
  ...(await original<typeof import("@/lib/llm")>()),
  resolveStoryModel: () => ({ model, label: "mock/story", providerOptions: {}, schemaInPrompt: false }),
}));

describe("user story: written in the team's format, then proofread (mock LLM, memory mode)", () => {
  it("two calls (writing with the exemplary stories, then proofreading); the proofread version is saved", async () => {
    const evolutions = await import("@/app/evolutions/_lib/store");
    const { writeStories } = await import("@/app/user-stories/_lib/agent");
    const { listStories } = await import("@/app/user-stories/_lib/store");
    const { memoryLlmCalls } = await import("@/lib/llm-usage");
    const id = await evolutions.createEvolution(
      { title: "Notifications Slack", problem: "", summary: "", kind: "new_feature", moduleId: null, featureId: null, rice: { impact: 1, confidence: 1, effort: 1 },
        signals: { blocking: "comfort", frequency: "daily", breadth: "team", clarity: "explicit", agreement: "same" }, effortSize: "S", riceRationale: "", groupingConfidence: "high", groupingDifferences: null },
      "run-0",
    );

    expect(await writeStories(id)).toEqual({ ok: true });
    expect(memoryLlmCalls().filter((c) => c.model === "mock/story").map((c) => c.usage)).toEqual(["user_stories", "user_stories_review"]);
    // The exemplary stories go with the writing call; the draft goes with the proofreading.
    expect(prompts[0]).toContain("Stories exemplaires");
    expect(prompts[0]).toContain("Partager l'avancement avec un client");
    expect(prompts[1]).toContain("User story à relire");

    const [story] = await listStories(id);
    expect(story!.model).toBe("mock/story (relue)");
    expect(story!.body).toContain("afin de réagir sans ouvrir l'outil.");
    expect(story!.body).toContain("assignée, terminée ou mentionne quelqu'un");
    expect(story!.body).toContain("Hors périmètre : réponses depuis Slack");
    expect(story!.body).toContain("Mesure du succès :\n- Part des projets connectés à Slack.");
  });
});
