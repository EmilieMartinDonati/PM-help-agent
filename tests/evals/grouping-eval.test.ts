import { describe, expect, it } from "vitest";
import { evaluateAnalysis } from "@/app/quality/_lib/analysis/analysis-eval";
import { defaultGoldenDataset } from "@/app/quality/_lib/golden/golden";
import { buildRuleSet } from "@/app/agent/_lib/rules";
import { mockModules } from "@/app/configuration/_lib/mock-modules";

describe("analysis evaluation", () => {
  it("measures the keyword grouping on the demo requests: perfect, or a topic broke", async () => {
    const r = await evaluateAnalysis(mockModules, buildRuleSet("analysis", null, []), null);
    expect(r.topics).toBe(defaultGoldenDataset().needs.length);
    // The keyword rules were written on this data: they must stay perfect.
    expect(r.foundPairs).toBe(r.expectedPairs);
    expect(r.correctLinks).toBe(r.links);
    expect(r.splitTopics).toBe(0);
    expect(r.mistakes).toEqual([]);
  });
});
