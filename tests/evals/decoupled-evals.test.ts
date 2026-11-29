import { describe, expect, it } from "vitest";
import { MockLanguageModelV4 } from "ai/test";
import { buildRuleSet } from "@/app/agent/_lib/rules";
import { mockModules } from "@/app/configuration/_lib/mock-modules";
import { evaluateGrouping } from "@/app/quality/_lib/grouping/grouping-eval";
import { evaluateRiceOnReference } from "@/app/quality/_lib/rice/rice-reference-eval";
import { referenceGroups } from "@/app/quality/_lib/rice/reference-groups";
import { evaluateEffort, scoreEffort } from "@/app/quality/_lib/effort/effort-eval";
import { defaultGoldenDataset } from "@/app/quality/_lib/golden/golden";
import { memoryLlmCalls } from "@/lib/llm-usage";

const ruleSet = buildRuleSet("analysis", null, []);
const dataset = defaultGoldenDataset();

/** A mock model that answers from the needs it receives (the JSON after "(JSON) :"). */
function mockModel(answer: (needs: { ref: string; nouvellesDemandes?: { id: string }[] }[]) => unknown) {
  return {
    label: "mock/eval",
    providerOptions: {},
    schemaInPrompt: false,
    model: new MockLanguageModelV4({
      doGenerate: async (options) => {
        const user = options.prompt.find((m) => m.role === "user")!;
        const text = (user.content as { type: string; text: string }[])[0]!.text;
        const needs = JSON.parse(text.slice(text.indexOf("\n") + 1));
        return {
          content: [{ type: "text", text: JSON.stringify(answer(needs)) }],
          finishReason: { unified: "stop", raw: "stop" },
          usage: { inputTokens: { total: 100, noCache: 100, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 10, text: 10, reasoning: 0 } },
          warnings: [],
        };
      },
    }),
  };
}

describe("Reference groups", () => {
  it("one group per need, with exactly its annotated requests and the catalog feature", () => {
    const { groups, feedbacks } = referenceGroups(dataset, mockModules);
    expect(groups).toHaveLength(dataset.needs.filter((n) => dataset.feedbacks.some((f) => f.requests.includes(n.key))).length);
    for (const { need, group } of groups) {
      expect(group.sources.map((s) => s.feedbackId).sort()).toEqual(dataset.feedbacks.filter((f) => f.requests.includes(need.key)).map((f) => f.id).sort());
      if (need.feature) expect(group.featureId).not.toBeNull();
    }
    expect(feedbacks.every((f) => dataset.feedbacks.find((g) => g.id === f.id)!.requests.length > 0)).toBe(true);
  });
});

describe("Grouping evaluation (rules, no LLM)", () => {
  it("measures the grouping alone over several runs", async () => {
    const r = await evaluateGrouping(mockModules, ruleSet, null, 2, dataset);
    expect(r.perRun).toHaveLength(2);
    expect(r.needs).toBeGreaterThan(10);
    expect(r.mean.error).toBeLessThan(0.2);
    expect(r.stability).toBe(1);
    expect(r.rows.every((row) => row.foundPerRun.length === 2)).toBe(true);
  });
});

describe("RICE evaluation on the reference groups (mock model)", () => {
  it("computes impact and confidence from the signals, and counts a skipped need", async () => {
    const model = mockModel((needs) => ({
      estimates: needs
        .filter((n) => n.ref !== "g1")
        .map((n) => ({
          ref: n.ref,
          requests: (n.nouvellesDemandes ?? []).map((d) => ({ feedbackId: d.id, clarity: "explicit", severity: "blocking", workaroundCost: "none", frequency: "daily", audience: "team", businessStakes: "none" })),
          agreement: "same",
          overallImpact: "high",
          rationale: "r",
        })),
    }));
    const r = await evaluateRiceOnReference(mockModules, ruleSet, model, 2, dataset);
    expect(r.topics.every((t) => t.values.impact.length === 2)).toBe(true);
    // g1 of each batch is skipped, in each run.
    expect(r.missing).toBe(2 * Math.ceil(r.needs / 8));
    expect(r.fields.impact.measured + r.fields.impact.missing).toBe(2 * r.needs);
    expect(r.signals.blocking).toBeGreaterThan(0);
    expect(r.fields.impactLlm.stability).toBe(1);
    expect(r.inputTokens).toBe(100 * 2 * Math.ceil(r.needs / 8));
  });
});

describe("Effort evaluation on the reference groups (mock model)", () => {
  it("compares the sizes with the expected ones, with the direction of the gap", async () => {
    const model = mockModel((needs) => ({ estimates: needs.map((n) => ({ ref: n.ref, reasoning: "Un écran.", effortSize: "M" })) }));
    const before = memoryLlmCalls().length;
    const r = await evaluateEffort(mockModules, ruleSet, model, 1, dataset);
    const expectedM = r.rows.filter((row) => row.expected === "M").length;
    expect(r.exact).toBeCloseTo(expectedM / r.needs);
    expect(r.rows.every((row) => row.sizes[0] === "M" && row.reasoning === "Un écran.")).toBe(true);
    expect(r.stability).toBe(1);
    expect(memoryLlmCalls().slice(before).every((c) => c.usage === "effort")).toBe(true);
  });

  it("scores over and under estimates, and missing answers", () => {
    const s = scoreEffort([
      { key: "a", label: "A", expected: "S", sizes: ["S", "M", null], reasoning: null },
      { key: "b", label: "B", expected: "XL", sizes: ["L", "L", "L"], reasoning: null },
    ]);
    expect(s).toMatchObject({ needs: 2, over: 1, under: 3, missing: 1 });
    expect(s.exact).toBeCloseTo(1 / 5);
    expect(s.withinOne).toBe(1);
    expect(s.bias).toBeCloseTo((1 - 3) / 5);
    expect(s.stability).toBeCloseTo((0.5 + 1) / 2);
  });
});
