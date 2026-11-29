import { describe, expect, it, vi } from "vitest";
import { MockLanguageModelV4 } from "ai/test";

// The store is server-only; without Supabase keys it runs in memory.
vi.mock("server-only", () => ({}));

/** The RICE call answers for the group it receives: both requests of the split evolution. */
let feedbackIds: string[] = [];
const model = new MockLanguageModelV4({
  doGenerate: async () => {
    const text = JSON.stringify({
      estimates: [
        {
          ref: "g1",
          requests: feedbackIds.map((feedbackId) => ({ feedbackId, clarity: "explicit", severity: "blocking", workaroundCost: "external_or_errors", frequency: "daily", audience: "team", businessStakes: "churn_risk" })),
          agreement: "same",
          overallImpact: "massive",
          rationale: "Recalculé",
        },
        { ref: "g2", requests: [], agreement: "same", overallImpact: "low", rationale: "Recalculé aussi" },
      ],
    });
    return { content: [{ type: "text", text }], finishReason: { unified: "stop", raw: "stop" }, usage: { inputTokens: { total: 100, noCache: 100, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 10, text: 10, reasoning: 0 } }, warnings: [] };
  },
});
/** The effort call, on its own model. */
const effortModel = new MockLanguageModelV4({
  doGenerate: async () => {
    const text = JSON.stringify({
      estimates: [
        { ref: "g1", reasoning: "Gros chantier.", effortSize: "L" },
        { ref: "g2", reasoning: "Petit réglage.", effortSize: "XS" },
      ],
    });
    return { content: [{ type: "text", text }], finishReason: { unified: "stop", raw: "stop" }, usage: { inputTokens: { total: 50, noCache: 50, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 5, text: 5, reasoning: 0 } }, warnings: [] };
  },
});

vi.mock("@/lib/llm", async (original) => ({
  ...(await original<typeof import("@/lib/llm")>()),
  resolveAnalysisModels: () => ({
    grouping: { model, label: "mock/regroup", providerOptions: {}, schemaInPrompt: false },
    rice: { model, label: "mock/regroup", providerOptions: {}, schemaInPrompt: false },
    effort: { model: effortModel, label: "mock/effort", providerOptions: {}, schemaInPrompt: false },
  }),
  analysisModelsLabel: () => "mock/regroup",
}));

describe("RICE computed again after a split (mock LLM, memory mode)", () => {
  it("one RICE call and one effort call for both evolutions: new signals per request, new effort and rationale, a po_regroup run", async () => {
    const issues = await import("@/app/issues/_lib/store");
    const store = await import("@/app/evolutions/_lib/store");
    const { recomputeRice } = await import("@/app/evolutions/_lib/regroup");
    const tag = crypto.randomUUID();
    await issues.insertFeedbacks(
      [0, 1, 2].map((i) => ({
        source: "email" as const, externalId: `${tag}-${i}`, authorName: `C${i}`, authorEmail: `c${i}@c${i}.fr`,
        subject: null, body: `Demande ${i}`, rating: null, receivedAt: new Date(2026, 10, i + 1).toISOString(), sourceUrl: null, raw: null,
      })),
    );
    const ids = issues.memoryFeedbacks().filter((f) => f.externalId.startsWith(tag)).map((f) => f.id);
    const id = await store.createEvolution(
      { title: "Notifications", problem: "", summary: "", kind: "new_feature", moduleId: null, featureId: null, rice: { impact: 0.5, confidence: 0.8, effort: 2 },
        signals: { blocking: "comfort", frequency: "weekly", breadth: "team", clarity: "explicit", agreement: "same" }, effortSize: "M", riceRationale: "Ancien", groupingConfidence: "medium", groupingDifferences: null },
      "run-0",
    );
    await store.addSources(id, ids.map((feedbackId) => ({ feedbackId, quote: "q" })), "run-0");

    const newId = await store.splitEvolution(id, { title: "Résumé quotidien", problem: "" }, [ids[2]!], true, { title: "Notifications en double", problem: "Doublons" });
    feedbackIds = ids.slice(0, 2);
    const result = await recomputeRice([id, newId]);
    expect(result).toEqual({ status: "recomputed", model: "mock/regroup", estimated: 2 });

    const all = await store.listEvolutions();
    const original = all.find((e) => e.id === id)!;
    expect(original).toMatchObject({ title: "Notifications en double", problem: "Doublons", riceRationale: "Recalculé Effort L : Gros chantier.", aiEffortSize: "L" });
    expect(original.sources.every((s) => s.signals?.severity === "blocking")).toBe(true);
    expect(original.rice.impact).toBeGreaterThan(1);
    expect(all.find((e) => e.id === newId)).toMatchObject({ riceRationale: "Recalculé aussi Effort XS : Petit réglage.", aiEffortSize: "XS" });
    // Not shown as the last analysis of new requests.
    expect((await store.getLatestRun())?.trigger).not.toBe("po_regroup");
  });
});
