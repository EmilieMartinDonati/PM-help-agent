import { describe, expect, it } from "vitest";
import { analyzeCorrections, correctionsTimeline, directionOf, magnitude, rollingTimeline, tendency, valueLabel, type JournalEntry } from "@/app/quality/_lib/analysis/corrections-analysis";

const entry = (over: Partial<JournalEntry>): JournalEntry => ({
  evolutionId: "e1", evolutionTitle: "Export", field: "frequency", action: "edit", aiValue: "occasional", previousValue: "occasional", newValue: "weekly", model: null, createdAt: "2026-11-29T10:00:00Z", ...over,
});

describe("Qualité → Corrections", () => {
  it("knows the direction of a correction on each scale", () => {
    expect(directionOf("frequency", "occasional", "weekly")).toBe("up");
    expect(directionOf("impact", "2", "1")).toBe("down");
    expect(directionOf("effort", "M", "L")).toBe("up");
    expect(directionOf("blocking", "unknown", "blocking")).toBe("filled");
    expect(directionOf("alignment", "unjudged", "off")).toBe("filled");
    expect(directionOf("reach", "3", "40")).toBe("up");
    expect(valueLabel("impact", "2")).toBe("Fort");
    expect(valueLabel("frequency", "unknown")).toBe("Fréquence non précisée");
  });

  it("counts one correction per evolution and value (the PO's last word), the most frequent ones, the answers to « à revoir »", () => {
    const at = (minute: number) => `2026-11-29T10:${String(minute).padStart(2, "0")}:00Z`;
    const a = analyzeCorrections(
      [
        // e1: three clicks on the frequency → one correction (the last one).
        entry({ createdAt: at(1), newValue: "daily" }),
        entry({ createdAt: at(2), newValue: "monthly" }),
        entry({ createdAt: at(3), newValue: "weekly" }),
        entry({ evolutionId: "e2", createdAt: at(4) }),
        entry({ evolutionId: "e3", aiValue: "unknown", newValue: "daily", createdAt: at(5) }),
        // e4: corrected, then back to the agent → no correction left.
        entry({ evolutionId: "e4", createdAt: at(6) }),
        entry({ evolutionId: "e4", action: "revert", newValue: "occasional", createdAt: at(7) }),
        entry({ field: "impact", aiValue: "2", newValue: "1", createdAt: at(8) }),
        entry({ evolutionId: "e5", action: "keep", createdAt: at(9) }),
        entry({ evolutionId: "e6", action: "auto_cleared", createdAt: at(10) }),
      ],
      [{ action: "split", before: [], after: [], recomputed: true, createdAt: "" }],
    );
    expect(a).toMatchObject({ decisions: 10, edits: 4, evolutions: 3, kept: 1, autoCleared: 1, grouping: { splits: 1, merges: 0 } });
    expect(a.byField[0]).toEqual({ field: "frequency", edits: 3, up: 2, down: 0, filled: 1, reverts: 1 });
    expect(a.transitions[0]).toEqual({ field: "frequency", from: "occasional", to: "weekly", count: 2 });
    expect(tendency(a.byField[0]!)).toBe("remonté 2 fois, précisé 1 fois là où l'agent ne savait pas : l'agent sous-estime");
  });

  it("weighs each correction by its size, and draws it on its day for its indicator", () => {
    expect(magnitude({ field: "impact", aiValue: "1", previousValue: "1", newValue: "2" })).toBe(1); // Moyen → Fort
    expect(magnitude({ field: "impact", aiValue: "0.5", previousValue: "0.5", newValue: "3" })).toBe(3); // Faible → Massif
    expect(magnitude({ field: "effort", aiValue: "XS", previousValue: "XS", newValue: "XL" })).toBe(3); // 4 notches, capped at 3
    expect(magnitude({ field: "frequency", aiValue: "unknown", previousValue: "unknown", newValue: "daily" })).toBe(1);
    expect(magnitude({ field: "reach", aiValue: null, previousValue: null, newValue: "40" })).toBe(1);
    expect(magnitude({ field: "reach", aiValue: null, previousValue: "10", newValue: "40" })).toBe(2); // ×4
    const now = Date.parse("2026-11-29T15:00:00Z");
    const days = correctionsTimeline(
      [
        entry({ field: "impact", aiValue: "0.5", newValue: "2", createdAt: "2026-11-29T09:00:00Z" }),
        entry({ evolutionId: "e2", field: "blocking", aiValue: "comfort", newValue: "blocking", createdAt: "2026-11-29T10:00:00Z" }),
        entry({ evolutionId: "e3", field: "effort", aiValue: "M", newValue: "L", createdAt: "2026-11-27T10:00:00Z" }),
      ],
      now,
      7,
    );
    expect(days).toHaveLength(7);
    // Faible → Fort (2) and a blocking signal Confort → Bloquant (2) both count for the impact.
    expect(days.at(-1)).toMatchObject({ values: { impact: 4, effort: 0 }, count: 2 });
    expect(days.at(-3)!.values.effort).toBe(1);
    // 7 rolling days: today sums everything of the week.
    expect(rollingTimeline(days, 7).at(-1)).toMatchObject({ values: { impact: 4, effort: 1 }, count: 3 });
    expect(rollingTimeline(days, 2).at(-1)!.values.effort).toBe(0);
  });
});
