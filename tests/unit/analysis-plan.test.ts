import { describe, expect, it } from "vitest";
import { mockModules } from "@/app/configuration/_lib/mock-modules";
import { mergeGroups } from "@/app/evolutions/_lib/analysis-llm";
import { lowestConfidence, planAnalysis } from "@/app/evolutions/_lib/analysis-plan";
import type { AnalysisEvolution, Group, RiceEstimate } from "@/app/evolutions/_lib/analysis-schema";

/* What the code does with the LLM's answers (given here by hand): checks, merges, signals, confidence. */

const proposal = (partial: Partial<AnalysisEvolution>): AnalysisEvolution => ({
  existingEvolutionId: null,
  title: "Export Excel",
  problem: "",
  summary: "",
  kind: "new_feature",
  moduleId: null,
  featureId: null,
  agreement: "similar",
  overallImpact: "medium",
  effortSize: "S",
  rationale: "",
  groupingConfidence: "high",
  groupingDifferences: null,
  sources: [],
  ...partial,
});

const blockingWeeklyTeam = { severity: "blocking", workaroundCost: "none", frequency: "weekly", audience: "team", businessStakes: "none" } as const;

describe("planAnalysis", () => {
  const exportCsv = mockModules.flatMap((m) => m.features).find((f) => f.name === "Export CSV")!;
  const context = { pendingIds: ["a", "b", "c"], existingIds: ["ev-1"], modules: mockModules, bodies: { a: "On veut un export Excel des rapports.", b: "Excel svp", c: "Merci" } };

  it("creates, completes, and leaves nothing pending", () => {
    const plan = planAnalysis(
      [
        proposal({ kind: "improvement", featureId: exportCsv.id, sources: [{ feedbackId: "a", quote: "export Excel des rapports", clarity: "explicit", signals: blockingWeeklyTeam }] }),
        proposal({ existingEvolutionId: "ev-1", sources: [{ feedbackId: "b", quote: "Excel" }] }),
      ],
      context,
    );
    expect(plan.creates).toHaveLength(1);
    expect(plan.creates[0].evolution).toMatchObject({ kind: "improvement", featureId: exportCsv.id, rice: { impact: 2, confidence: 0.8, effort: 1 } });
    expect(plan.creates[0].sources[0].quote).toBe("export Excel des rapports");
    expect(plan.updates).toEqual([expect.objectContaining({ id: "ev-1", sources: [{ feedbackId: "b", quote: "Excel", clarity: null, signals: null }] })]);
    expect(plan.unassigned).toEqual(["c"]);
  });

  it("ignores unknown feedbacks and evolutions, and invented quotes", () => {
    const plan = planAnalysis(
      [
        proposal({ sources: [{ feedbackId: "zzz", quote: "x" }] }),
        proposal({ title: "Autre", existingEvolutionId: "unknown", sources: [{ feedbackId: "a", quote: "phrase inventée" }] }),
      ],
      context,
    );
    expect(plan.updates).toHaveLength(0);
    expect(plan.creates).toHaveLength(1);
    expect(plan.creates[0].evolution.title).toBe("Autre");
    // Not in the message: replaced by its start.
    expect(plan.creates[0].sources[0].quote).toBe("On veut un export Excel des rapports.");
  });

  it("merges duplicate titles and turns an unknown improvement into a new need", () => {
    const plan = planAnalysis(
      [
        proposal({ kind: "improvement", featureId: "nope", sources: [{ feedbackId: "a", quote: "" }] }),
        proposal({ title: "export excel", sources: [{ feedbackId: "b", quote: "" }] }),
      ],
      context,
    );
    expect(plan.creates).toHaveLength(1);
    expect(plan.creates[0].evolution.kind).toBe("new_feature");
    expect(plan.creates[0].sources.map((s) => s.feedbackId)).toEqual(["a", "b"]);
  });
});

describe("two calls: grouping then RICE", () => {
  const group = (partial: Partial<Group>): Group => ({
    existingEvolutionId: null,
    title: "Export Excel",
    problem: "",
    summary: "",
    kind: "new_feature",
    moduleId: null,
    featureId: null,
    confidence: "high",
    differences: null,
    sources: [{ feedbackId: "a", quote: "Excel" }],
    ...partial,
  });
  const estimate = (ref: string): RiceEstimate => ({
    ref,
    requests: [{ feedbackId: "a", clarity: "solution_only", severity: "blocking", workaroundCost: "none", frequency: "daily", audience: "team", businessStakes: "none" }],
    agreement: "same",
    overallImpact: "high",
    rationale: "ok",
  });

  it("joins each group to its estimate by ref, and flags a missing one", () => {
    const merged = mergeGroups(
      [group({ confidence: "low", differences: "  PDF ou Excel  " }), group({ title: "Mode sombre" })],
      new Map([["g1", estimate("g1")]]),
      new Map([["g1", { ref: "g1", reasoning: "Un format d'export.", effortSize: "S" as const }]]),
    );
    expect(merged[0]).toMatchObject({ title: "Export Excel", effortSize: "S", groupingConfidence: "low", groupingDifferences: "PDF ou Excel" });
    expect(merged[0]).not.toHaveProperty("ref");
    expect(merged[0].sources).toEqual([{ feedbackId: "a", quote: "Excel", clarity: "solution_only", signals: { severity: "blocking", workaroundCost: "none", frequency: "daily", audience: "team", businessStakes: "none" } }]);
    expect(merged[1]).toMatchObject({ title: "Mode sombre", effortSize: "M", groupingConfidence: "high", groupingDifferences: null });
    expect(merged[1].rationale).toMatch(/non fournie/);
  });

  it("takes the best clarity of all the requests, old and new", () => {
    const plan = planAnalysis(
      [
        proposal({ agreement: "same", sources: [{ feedbackId: "a", quote: "", clarity: "solution_only", signals: blockingWeeklyTeam }, { feedbackId: "b", quote: "", clarity: "explicit", signals: blockingWeeklyTeam }] }),
        proposal({ existingEvolutionId: "ev-1", agreement: "same", sources: [{ feedbackId: "c", quote: "", clarity: "solution_only", signals: blockingWeeklyTeam }] }),
      ],
      { pendingIds: ["a", "b", "c"], existingIds: ["ev-1"], modules: mockModules, bodies: {}, existingClarities: { "ev-1": ["partial", null] } },
    );
    // explicit (2) + same (2) + 2 companies (1) = 5 points → 100 %.
    expect(plan.creates[0].evolution.signals.clarity).toBe("explicit");
    expect(plan.creates[0].evolution.rice.confidence).toBe(1);
    // The existing "partial" beats the new "solution_only": 1 + 2 + 0 = 3 → 80 %.
    expect(plan.updates[0].proposal.signals.clarity).toBe("partial");
    expect(plan.updates[0].proposal.rice.confidence).toBe(0.8);
  });

  it("keeps the least confident grouping when two answers are merged", () => {
    expect(lowestConfidence("high", "medium")).toBe("medium");
    expect(lowestConfidence("low", "high")).toBe("low");
    const plan = planAnalysis(
      [
        proposal({ existingEvolutionId: "ev-1", groupingConfidence: "high", sources: [{ feedbackId: "a", quote: "" }] }),
        proposal({ existingEvolutionId: "ev-1", groupingConfidence: "low", groupingDifferences: "formats différents", sources: [{ feedbackId: "b", quote: "" }] }),
      ],
      { pendingIds: ["a", "b"], existingIds: ["ev-1"], modules: mockModules, bodies: {} },
    );
    expect(plan.updates[0].proposal).toMatchObject({ groupingConfidence: "low", groupingDifferences: "formats différents" });
  });
});
