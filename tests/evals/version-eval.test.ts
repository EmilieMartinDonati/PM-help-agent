import { describe, expect, it } from "vitest";
import { defaultGoldenDataset } from "@/app/quality/_lib/golden/golden";
import { buildRuleSet } from "@/app/agent/_lib/rules";
import { evaluateVersion, fingerprintOf, versionKeyOf } from "@/app/quality/_lib/analysis/version-eval";
import { METRICS } from "@/app/quality/_lib/analysis/version-eval-shared";
import { mockModules } from "@/app/configuration/_lib/mock-modules";

const ruleSet = buildRuleSet("analysis", null, []);

describe("versioned evaluation of the analysis", () => {
  it("measures 0 % error when fed the reference (keyword grouping, reference signals)", async () => {
    const out = await evaluateVersion({ modules: mockModules, ruleSet, models: null, runs: 2 });
    for (const m of METRICS) expect(out.result.summary[m], m).toEqual({ mean: 0, min: 0, max: 0 });
    expect(out.result.perRun).toHaveLength(2);
    expect(out.result.needs).toHaveLength(defaultGoldenDataset().needs.length);
    expect(out.answers).toHaveLength(2);
  });

  it("replays stored answers without the model, with the same result", async () => {
    const first = await evaluateVersion({ modules: mockModules, ruleSet, models: null, runs: 1 });
    const replay = await evaluateVersion({ modules: mockModules, ruleSet, models: null, runs: 0, replay: first.answers });
    expect(replay.result).toEqual(first.result);
    expect(replay.model).toMatch(/rejeu/);
  });

  it("counts an error when the answers disagree with the reference", async () => {
    const first = await evaluateVersion({ modules: mockModules, ruleSet, models: null, runs: 1 });
    // The model would have said "comfort" for every request: the impact goes wrong on the needs that are not comfort.
    const comfort = first.answers.map((run) => run.map((batch) => batch.map((e) => ({ ...e, sources: e.sources.map((s) => ({ ...s, signals: s.signals && { ...s.signals, severity: "comfort" as const } })) }))));
    const replay = await evaluateVersion({ modules: mockModules, ruleSet, models: null, runs: 0, replay: comfort });
    expect(replay.result.summary.impact.mean).toBeGreaterThan(0);
    expect(replay.result.summary.grouping.mean).toBe(0);
  });

  it("gives the same version for the same inputs, a new one when one changes", () => {
    const dataset = defaultGoldenDataset();
    const a = fingerprintOf(null, ruleSet, dataset, mockModules);
    expect(versionKeyOf(fingerprintOf(null, buildRuleSet("analysis", null, []), defaultGoldenDataset(), mockModules))).toBe(versionKeyOf(a));
    const withInstruction = buildRuleSet("analysis", null, [{ id: "r", scope: "analysis", text: "Sois bref.", author: "product_owner", enabled: true, position: 0, createdAt: "", updatedAt: "" }]);
    const b = fingerprintOf(null, withInstruction, dataset, mockModules);
    expect(b.groupingPrompt).not.toBe(a.groupingPrompt);
    expect(b.groupingSchema).toBe(a.groupingSchema);
    // Reordering the needs on screen is not a new version.
    const reordered = { ...dataset, needs: dataset.needs.map((n, i) => ({ ...n, position: 100 - i })) };
    expect(fingerprintOf(null, ruleSet, reordered, mockModules).goldenNeeds).toBe(a.goldenNeeds);
  });
});
