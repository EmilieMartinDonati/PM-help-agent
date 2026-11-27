import { describe, expect, it } from "vitest";
import { buildRuleSet } from "@/app/agent/_lib/rules";
import { evaluateRice, summarize } from "@/app/agent/_lib/rice-eval";
import { mockModules } from "@/app/configuration/_lib/mock-modules";

describe("RICE evaluation", () => {
  it("the rule-based analysis matches the golden data and is stable", async () => {
    const r = await evaluateRice(mockModules, buildRuleSet("analysis", null, []), null, 2);
    expect(r.topics).toHaveLength(13);
    expect(r.fields.impact.exact).toBe(1);
    expect(r.fields.effort.exact).toBe(1);
    expect(r.fields.impact.stability).toBe(1);
    expect(r.signals.blocking).toBe(1);
  });

  it("measures distance in steps and stability", () => {
    const golden = { impact: 1, confidence: 0.8, effort: 2, signals: { blocking: "workaround", frequency: "weekly", breadth: "team", clarity: "explicit" } };
    const { fields } = summarize([
      { topic: "dark-mode", label: "x", golden, values: { impact: [1, 2, 3, null], confidence: [0.8, 0.8, 0.8, null], effort: [2, 2, 2, null] }, signals: [] },
    ]);
    expect(fields.impact.measured).toBe(3);
    expect(fields.impact.missing).toBe(1);
    expect(fields.impact.exact).toBeCloseTo(1 / 3);
    expect(fields.impact.withinOne).toBeCloseTo(2 / 3);
    expect(fields.impact.meanSteps).toBeCloseTo(1);
    expect(fields.impact.stability).toBeCloseTo(1 / 3);
    expect(fields.confidence.stability).toBe(1);
  });
});
