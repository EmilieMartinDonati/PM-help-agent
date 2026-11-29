import { describe, expect, it } from "vitest";
import { MockLanguageModelV4 } from "ai/test";
import { mockModules } from "@/app/configuration/_lib/mock-modules";
import { analyzeWithLlm } from "@/app/evolutions/_lib/analysis-llm";
import { memoryLlmCalls } from "@/lib/llm-usage";

const answers = [
  { groups: [
    { existingEvolutionId: null, title: "Export Excel", problem: "p", summary: "s", kind: "new_feature", moduleId: null, featureId: null, confidence: "medium", differences: "PDF vs Excel", sources: [{ feedbackId: "a", quote: "Excel" }, { feedbackId: "b", quote: "PDF" }] },
    { existingEvolutionId: null, title: "Fantôme", problem: "", summary: "", kind: "new_feature", moduleId: null, featureId: null, confidence: "low", differences: null, sources: [{ feedbackId: "zzz", quote: "x" }] },
  ] },
  { estimates: [{
    ref: "g1",
    requests: [
      { feedbackId: "a", clarity: "explicit", severity: "costly_workaround", workaroundCost: "hours_weekly", frequency: "weekly", audience: "team", businessStakes: "none" },
      { feedbackId: "b", clarity: "solution_only", severity: "unknown", workaroundCost: "none", frequency: "unknown", audience: "unknown", businessStakes: "none" },
    ],
    agreement: "similar",
    overallImpact: "high",
    effortSize: "S",
    rationale: "r",
  }] },
];
const prompts: string[] = [];
let i = 0;
/** Each step gets its own model: the call log must name the right one. */
const mockModel = () =>
  new MockLanguageModelV4({
    doGenerate: async (options) => {
      prompts.push(JSON.stringify(options.prompt));
      const text = JSON.stringify(answers[i++]);
      return { content: [{ type: "text", text }], finishReason: { unified: "stop", raw: "stop" }, usage: { inputTokens: { total: 100, noCache: 100, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 10, text: 10, reasoning: 0 } }, warnings: [] };
    },
  });
const models = {
  grouping: { model: mockModel(), label: "mock/small", providerOptions: {}, schemaInPrompt: false },
  rice: { model: mockModel(), label: "mock/big", providerOptions: {}, schemaInPrompt: false },
};

describe("analyzeWithLlm (mock model)", () => {
  it("makes two tracked calls and merges them", async () => {
    const r = await analyzeWithLlm(
      [{ id: "a", source: "email", subject: null, body: "On veut Excel" }, { id: "b", source: "email", subject: null, body: "Et du PDF" }],
      [], mockModules, models,
    );
    expect(i).toBe(2);
    expect(r.evolutions).toHaveLength(1);
    expect(r.evolutions[0]).toMatchObject({ title: "Export Excel", groupingConfidence: "medium", groupingDifferences: "PDF vs Excel", effortSize: "S" });
    expect(r.evolutions[0].sources[0].signals).toMatchObject({ severity: "costly_workaround", workaroundCost: "hours_weekly" });
    expect(r.evolutions[0].sources.map((s) => s.clarity)).toEqual(["explicit", "solution_only"]);
    expect(r.usage).toEqual({ inputTokens: 200, outputTokens: 20 });
    expect(memoryLlmCalls().map((c) => [c.usage, c.model, c.metadata.items, c.success])).toEqual([["grouping", "mock/small", 2, true], ["rice", "mock/big", 1, true]]);
    expect(prompts[1]).toContain("Et du PDF");
    expect(prompts[1]).not.toContain("Fantôme");
  });
});
