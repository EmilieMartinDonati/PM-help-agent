import { describe, expect, it } from "vitest";
import { computeStats, CONFIDENCE_SCALE, effortFromSize, IMPACT_SCALE, quadrantOf, riceScore, snap } from "@/app/evolutions/_lib/rice";
import type { EvolutionSource } from "@/app/evolutions/_lib/types";

/* RICE scales, score, quadrants and request statistics: computed by the code, never by the LLM. */

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse("2026-11-26T12:00:00Z");
const source = (daysAgo: number, channel: EvolutionSource["source"] = "email", rating: number | null = null): EvolutionSource => ({
  feedbackId: `f${daysAgo}${channel}`,
  quote: "",
  source: channel,
  authorName: null,
  authorEmail: null,
  subject: null,
  body: "",
  rating,
  receivedAt: new Date(NOW - daysAgo * DAY).toISOString(),
  sourceUrl: null,
  clarity: null,
  signals: null,
  linkedAt: null,
  churnRisk: false,
});

describe("RICE", () => {
  it("uses the number of requests as reach unless the PO sets one", () => {
    const rice = { reach: null, impact: 2, confidence: 0.8, effort: 1 };
    expect(riceScore(rice, { requests: 5 })).toBe(8);
    expect(riceScore({ ...rice, reach: 100 }, { requests: 5 })).toBe(160);
  });

  it("snaps the model's values to the scales", () => {
    expect(snap(1.6, IMPACT_SCALE)).toBe(2);
    expect(snap(0.3, IMPACT_SCALE)).toBe(0.25);
    expect(snap(0.7, CONFIDENCE_SCALE)).toBe(0.8);
    expect(snap(Number.NaN, IMPACT_SCALE)).toBe(1);
    expect(effortFromSize("xl")).toBe(8);
    expect(effortFromSize("?")).toBe(2);
  });

  it("places evolutions in the impact × effort quadrants", () => {
    expect(quadrantOf({ impact: 2, effort: 1 })).toBe("quick_win");
    expect(quadrantOf({ impact: 3, effort: 8 })).toBe("big_bet");
    expect(quadrantOf({ impact: 1, effort: 2 })).toBe("fill_in");
    expect(quadrantOf({ impact: 0.5, effort: 4 })).toBe("money_pit");
  });

  it("computes frequencies and trend from the sources, not from the LLM", () => {
    const stats = computeStats([source(1, "trustpilot", 2), source(3, "gorgias"), source(20), source(45, "trustpilot", 4)], NOW);
    expect(stats).toMatchObject({ requests: 4, last7Days: 2, last30Days: 3, previous30Days: 1, trend: "up", averageRating: 3 });
    expect(stats.byChannel).toEqual({ email: 1, trustpilot: 2, gorgias: 1 });
    expect(stats.lastRequestAt).toBe(new Date(NOW - DAY).toISOString());
    expect(computeStats([], NOW)).toMatchObject({ requests: 0, trend: "stable", averageRating: null, lastRequestAt: null });
  });
});
