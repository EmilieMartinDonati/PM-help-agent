import { describe, expect, it } from "vitest";
import { evaluateAnalysis } from "@/app/agent/_lib/analysis-eval";
import { buildRuleSet } from "@/app/agent/_lib/rules";
import { mockModules } from "@/app/configuration/_lib/mock-modules";

describe("analysis evaluation", () => {
  it("measures the rule-based grouping on the demo requests", async () => {
    const r = await evaluateAnalysis(mockModules, buildRuleSet("analysis", null, []), null);
    expect(r.feedbacks).toBe(45);
    expect(r.expectedPairs).toBe(48);
    expect(r.topics).toBe(13);
    // The rules were written on this data: they must stay perfect, or a topic broke.
    expect(r.foundPairs).toBe(r.expectedPairs);
    expect(r.correctLinks).toBe(r.links);
    expect(r.splitTopics).toBe(0);
    expect(r.mistakes).toEqual([]);
  });
});
