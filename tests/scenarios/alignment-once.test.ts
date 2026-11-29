import { describe, expect, it, vi } from "vitest";

// Memory mode; without an LLM the alignment matches words of the strategy.
vi.mock("server-only", () => ({}));

const signals = { blocking: "comfort", frequency: "weekly", breadth: "team", clarity: "explicit", agreement: "same" } as const;
const newEvolution = (title: string) => ({
  title, problem: title, summary: title, kind: "new_feature" as const, moduleId: null, featureId: null,
  rice: { impact: 1, confidence: 0.8, effort: 2 }, signals, effortSize: "M" as const, riceRationale: "",
  groupingConfidence: "high" as const, groupingDifferences: null,
});

describe("Strategic alignment: judged once, the strategy is a one-shot setting", () => {
  it("a new strategy does not judge the evolutions again; new evolutions are judged", async () => {
    const strategyStore = await import("@/app/configuration/_lib/strategy-store");
    const store = await import("@/app/evolutions/_lib/store");
    const { alignEvolutions } = await import("@/app/evolutions/_lib/alignment");
    const fitOf = async (id: string) => (await store.listEvolutions()).find((e) => e.id === id)!;

    await strategyStore.saveStrategy({ ...(await strategyStore.getStrategy()), strategy: "Priorité du semestre : l'application mobile pour les équipes terrain." });
    const mobile = await store.createEvolution(newEvolution("Application mobile"), "run-1");
    expect((await alignEvolutions(null)).judged).toBe(1);
    const first = await fitOf(mobile);
    expect(first.strategyVersion).not.toBeNull();

    // The PO rewrites the strategy: nothing is judged again.
    await strategyStore.saveStrategy({ ...(await strategyStore.getStrategy()), strategy: "Priorité du semestre : les intégrations Teams et Slack." });
    expect((await alignEvolutions(null)).judged).toBe(0);
    expect(await fitOf(mobile)).toMatchObject({ strategicFit: first.strategicFit, strategyVersion: first.strategyVersion });

    // A new evolution is judged, against the new strategy.
    const teams = await store.createEvolution(newEvolution("Intégration Teams"), "run-2");
    expect((await alignEvolutions(null)).judged).toBe(1);
    expect((await fitOf(teams)).strategyVersion).not.toBe(first.strategyVersion);
  });
});
