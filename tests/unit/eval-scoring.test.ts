import { describe, expect, it } from "vitest";
import { notches, rescoreResult, RICE_SCORING, valueError, type NeedResult, type VersionEvalResult } from "@/app/quality/_lib/analysis/version-eval-shared";

const need = (key: string, golden: NeedResult["golden"], found: Partial<NeedResult["runs"][number]> | null): NeedResult => ({
  key,
  label: key,
  expectedRequests: 2,
  golden,
  runs: [found ? { requests: 2, evolutions: 1, impact: null, confidence: null, effort: null, signals: null, ...found } : { requests: null, evolutions: 0, impact: null, confidence: null, effort: null, signals: null }],
});

describe("scoring impact, confidence, effort (Qualité → Évaluations)", () => {
  it("one notch away counts for half, further for one", () => {
    expect(notches("impact", 1, 2)).toBe(1);
    expect(valueError("impact", 2, 2)).toBe(0);
    expect(valueError("impact", 1, 2)).toBe(0.5); // Moyen for Fort
    expect(valueError("impact", 0.5, 2)).toBe(1); // Faible for Fort
    expect(valueError("confidence", 0.8, 1)).toBe(0.5);
    expect(valueError("effort", 4, 1)).toBe(1); // L for S
    expect(valueError("effort", null, 1)).toBeNull();
  });

  it("scores stored results again: needs not found are left out (counted in Regroupement and Reach)", () => {
    const stored: VersionEvalResult = {
      perRun: [{ grouping: 0.3, reach: 0.4, impact: 1, confidence: 1, effort: 1 }],
      summary: { grouping: { mean: 0.3, min: 0.3, max: 0.3 }, reach: { mean: 0.4, min: 0.4, max: 0.4 }, impact: { mean: 1, min: 1, max: 1 }, confidence: { mean: 1, min: 1, max: 1 }, effort: { mean: 1, min: 1, max: 1 } },
      needs: [
        need("exact", { impact: 2, confidence: 1, effort: 2 }, { impact: 2, confidence: 1, effort: 2 }),
        need("close", { impact: 2, confidence: 1, effort: 2 }, { impact: 1, confidence: 0.8, effort: 4 }),
        need("missing", { impact: 2, confidence: 1, effort: 2 }, null),
      ],
      mistakes: [],
    };
    const r = rescoreResult(stored);
    expect(r.riceScoring).toBe(RICE_SCORING);
    expect(r.summary.impact.mean).toBe(0.25); // (0 + ½) / 2 needs found
    expect(r.summary.effort.mean).toBe(0.25);
    expect(r.summary.grouping.mean).toBe(0.3); // untouched
    expect(rescoreResult(r)).toBe(r);
  });
});
