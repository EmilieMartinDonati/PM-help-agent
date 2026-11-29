import { describe, expect, it } from "vitest";
import { MockLanguageModelV4 } from "ai/test";
import { mockModules } from "@/app/configuration/_lib/mock-modules";
import { analyzeWithLlm } from "@/app/evolutions/_lib/analysis-llm";
import { memoryLlmCalls } from "@/lib/llm-usage";

const answers = {
  grouping: { groups: [
    { existingTopicId: null, title: "Export Excel", problem: "p", summary: "s", kind: "new_feature", moduleId: null, featureId: null, confidence: "medium", differences: "PDF vs Excel", sources: [{ feedbackId: "a", quote: "Excel" }, { feedbackId: "b", quote: "PDF" }] },
    { existingTopicId: null, title: "Fantôme", problem: "", summary: "", kind: "new_feature", moduleId: null, featureId: null, confidence: "low", differences: null, sources: [{ feedbackId: "zzz", quote: "x" }] },
  ] },
  rice: { estimates: [{
    ref: "g1",
    requests: [
      { feedbackId: "a", clarity: "explicit", severity: "costly_workaround", workaroundCost: "hours_weekly", frequency: "weekly", audience: "team", businessStakes: "none" },
      { feedbackId: "b", clarity: "solution_only", severity: "unknown", workaroundCost: "none", frequency: "unknown", audience: "unknown", businessStakes: "none" },
    ],
    agreement: "similar",
    overallImpact: "high",
    rationale: "r",
  }] },
  effort: { estimates: [{ ref: "g1", reasoning: "Deux formats d'export à ajouter.", effortSize: "S" }] },
};
const prompts: Record<string, string> = {};
let i = 0;
/** Each step gets its own model: the call log must name the right one. */
const mockModel = (step: keyof typeof answers) =>
  new MockLanguageModelV4({
    doGenerate: async (options) => {
      i++;
      prompts[step] = JSON.stringify(options.prompt);
      const text = JSON.stringify(answers[step]);
      return { content: [{ type: "text", text }], finishReason: { unified: "stop", raw: "stop" }, usage: { inputTokens: { total: 100, noCache: 100, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 10, text: 10, reasoning: 0 } }, warnings: [] };
    },
  });
const models = {
  grouping: { model: mockModel("grouping"), label: "mock/small", providerOptions: {}, schemaInPrompt: false },
  rice: { model: mockModel("rice"), label: "mock/big", providerOptions: {}, schemaInPrompt: false },
  effort: { model: mockModel("effort"), label: "mock/effort", providerOptions: {}, schemaInPrompt: false },
};

describe("analyzeWithLlm (mock model)", () => {
  it("makes three tracked calls (grouping, RICE, effort) and merges them", async () => {
    const r = await analyzeWithLlm(
      [{ id: "a", source: "email", subject: null, body: "On veut Excel" }, { id: "b", source: "email", subject: null, body: "Et du PDF" }],
      [], mockModules, models,
    );
    expect(i).toBe(3);
    expect(r.evolutions).toHaveLength(1);
    expect(r.evolutions[0]).toMatchObject({ title: "Export Excel", groupingConfidence: "medium", groupingDifferences: "PDF vs Excel", effortSize: "S" });
    expect(r.evolutions[0].sources[0].signals).toMatchObject({ severity: "costly_workaround", workaroundCost: "hours_weekly" });
    expect(r.evolutions[0].sources.map((s) => s.clarity)).toEqual(["explicit", "solution_only"]);
    expect(r.evolutions[0].rationale).toBe("r Effort S : Deux formats d'export à ajouter.");
    expect(r.usage).toEqual({ inputTokens: 300, outputTokens: 30 });
    const calls = memoryLlmCalls().map((c) => [c.usage, c.model, c.metadata.items, c.success]);
    expect(calls[0]).toEqual(["grouping", "mock/small", 2, true]);
    expect(calls.slice(1).sort()).toEqual([["effort", "mock/effort", 1, true], ["rice", "mock/big", 1, true]]);
    expect(prompts.rice).toContain("Et du PDF");
    expect(prompts.rice).not.toContain("Fantôme");
    // The effort call sees the need and the extracts, not the whole messages.
    expect(prompts.effort).toContain("Export Excel");
    expect(prompts.effort).not.toContain("Et du PDF");
  });
});
