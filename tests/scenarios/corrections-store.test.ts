import { describe, expect, it, vi } from "vitest";

// The store is server-only; without Supabase keys it runs in memory.
vi.mock("server-only", () => ({}));

describe("PO corrections in the store (memory mode)", () => {
  it("corrects, keeps through an analysis, flags, and logs every decision", async () => {
    const { correctEvolution, createEvolution, listEvolutions, memoryCorrections, refreshEvolution } = await import("@/app/evolutions/_lib/store");
    const signals = { blocking: "comfort", frequency: "weekly", breadth: "team", clarity: "explicit", agreement: "same" } as const;
    const id = await createEvolution(
      { title: "Tâches récurrentes", problem: "", summary: "", kind: "new_feature", moduleId: null, featureId: null, rice: { impact: 0.5, confidence: 0.8, effort: 2 }, signals, effortSize: "M", riceRationale: "", groupingConfidence: "high", groupingDifferences: null },
      "run-1",
    );

    expect(await correctEvolution(id, { type: "edit", field: "blocking", value: "workaround" })).toBe(true);
    let e = (await listEvolutions()).find((x) => x.id === id)!;
    expect(e.signals?.blocking).toBe("workaround");
    expect(e.aiSignals?.blocking).toBe("comfort");
    expect(e.rice.impact).toBe(1); // workaround + weekly + team = Moyen

    const proposal = (blocking: "comfort" | "blocking") => ({
      rice: { impact: 0, confidence: 0, effort: 2 },
      signals: { ...signals, blocking },
      effortSize: "M" as const,
      companies: 2,
      llmImpact: 1,
      riceRationale: "r",
      summary: null,
      groupingConfidence: "high" as const,
      groupingDifferences: null,
    });

    // Same AI opinion: the PO's value stays, nothing to review.
    await refreshEvolution(id, proposal("comfort"), "run-2");
    e = (await listEvolutions()).find((x) => x.id === id)!;
    expect(e.signals?.blocking).toBe("workaround");
    expect(e.poToReview).toEqual([]);

    // The AI changes its mind: still the PO's value, flagged.
    await refreshEvolution(id, proposal("blocking"), "run-3");
    e = (await listEvolutions()).find((x) => x.id === id)!;
    expect(e.signals?.blocking).toBe("workaround");
    expect(e.poToReview).toEqual(["blocking"]);

    await correctEvolution(id, { type: "review", field: "blocking", choice: "accept_ai" });
    e = (await listEvolutions()).find((x) => x.id === id)!;
    expect(e.signals?.blocking).toBe("blocking");
    expect(e.poOverrides).toEqual({});
    expect(e.rice.impact).toBe(2);

    expect(memoryCorrections().filter((c) => c.evolutionId === id).map((c) => [c.field, c.action, c.aiValue, c.previousValue, c.newValue])).toEqual([
      ["blocking", "edit", "comfort", "comfort", "workaround"],
      ["blocking", "accept_ai", "blocking", "workaround", "blocking"],
    ]);
  });

  it("corrects the alignment, keeps it when the agent judges again, logs it with the strategy", async () => {
    const { correctEvolution, createEvolution, listEvolutions, memoryCorrections, setStrategicFits } = await import("@/app/evolutions/_lib/store");
    const signals = { blocking: "comfort", frequency: "weekly", breadth: "team", clarity: "explicit", agreement: "same" } as const;
    const id = await createEvolution(
      { title: "Mode sombre", problem: "", summary: "", kind: "new_feature", moduleId: null, featureId: null, rice: { impact: 0.5, confidence: 0.8, effort: 2 }, signals, effortSize: "M", riceRationale: "", groupingConfidence: "high", groupingDifferences: null },
      "run-1",
    );
    await setStrategicFits([{ id, fit: "off", reason: "Hors des priorités du semestre." }], "v1", "Stratégie v1");

    expect(await correctEvolution(id, { type: "edit", field: "alignment", value: "aligned" })).toBe(true);
    let e = (await listEvolutions()).find((x) => x.id === id)!;
    expect([e.strategicFit, e.aiStrategicFit]).toEqual(["aligned", "off"]);

    // New strategy, the agent still says "off": the PO's value stays.
    await setStrategicFits([{ id, fit: "off", reason: "Toujours hors priorités." }], "v2", "Stratégie v2");
    e = (await listEvolutions()).find((x) => x.id === id)!;
    expect(e.strategicFit).toBe("aligned");
    expect(e.poToReview).toEqual([]);

    // Then "neutral": still the PO's value, flagged.
    await setStrategicFits([{ id, fit: "neutral", reason: "Neutre." }], "v3", "Stratégie v3");
    e = (await listEvolutions()).find((x) => x.id === id)!;
    expect(e.strategicFit).toBe("aligned");
    expect(e.poToReview).toEqual(["alignment"]);

    const logged = memoryCorrections().filter((c) => c.evolutionId === id);
    expect(logged.map((c) => [c.field, c.action, c.aiValue, c.newValue, c.strategy])).toEqual([["alignment", "edit", "off", "aligned", ""]]);
  });
});
