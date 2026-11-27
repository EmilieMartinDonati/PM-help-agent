import { describe, expect, it } from "vitest";
import { mockModules } from "@/app/configuration/_lib/mock-modules";
import { planAnalysis } from "@/app/evolutions/_lib/analysis-plan";
import type { AnalysisEvolution } from "@/app/evolutions/_lib/analysis-schema";
import { heuristicAnalysis } from "@/app/evolutions/_lib/heuristic-analysis";
import { computeStats, CONFIDENCE_SCALE, effortFromSize, IMPACT_SCALE, quadrantOf, riceScore, snap } from "@/app/evolutions/_lib/rice";
import type { EvolutionSource } from "@/app/evolutions/_lib/types";
import { REQUEST_TOPICS, simulatedEmails, simulatedReviews, simulatedTickets } from "@/app/issues/_lib/simulated-data";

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

const proposal = (partial: Partial<AnalysisEvolution>): AnalysisEvolution => ({
  existingEvolutionId: null,
  title: "Export Excel",
  problem: "",
  summary: "",
  kind: "new_feature",
  moduleId: null,
  featureId: null,
  blocking: "blocking",
  frequency: "weekly",
  breadth: "team",
  clarity: "explicit",
  agreement: "similar",
  effortSize: "S",
  rationale: "",
  sources: [],
  ...partial,
});

describe("planAnalysis", () => {
  const exportCsv = mockModules.flatMap((m) => m.features).find((f) => f.name === "Export CSV")!;
  const context = { pendingIds: ["a", "b", "c"], existingIds: ["ev-1"], modules: mockModules, bodies: { a: "On veut un export Excel des rapports.", b: "Excel svp", c: "Merci" } };

  it("creates, completes, and leaves nothing pending", () => {
    const plan = planAnalysis(
      [
        proposal({ kind: "improvement", featureId: exportCsv.id, sources: [{ feedbackId: "a", quote: "export Excel des rapports" }] }),
        proposal({ existingEvolutionId: "ev-1", sources: [{ feedbackId: "b", quote: "Excel" }] }),
      ],
      context,
    );
    expect(plan.creates).toHaveLength(1);
    expect(plan.creates[0].evolution).toMatchObject({ kind: "improvement", featureId: exportCsv.id, rice: { impact: 2, confidence: 0.8, effort: 1 } });
    expect(plan.creates[0].sources[0].quote).toBe("export Excel des rapports");
    expect(plan.updates).toEqual([expect.objectContaining({ id: "ev-1", sources: [{ feedbackId: "b", quote: "Excel" }] })]);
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

describe("rule-based grouping on the demo data", () => {
  const items = [
    ...simulatedReviews.map((r) => ({ id: r.id, source: "trustpilot", subject: r.title, body: r.text, expected: r.expected.requests })),
    ...simulatedTickets.map((t) => ({ id: t.id, source: "gorgias", subject: t.subject, body: t.message, expected: t.expected.requests })),
    ...simulatedEmails.map((e) => ({ id: e.id, source: "email", subject: e.subject, body: e.text, expected: e.expected.requests })),
  ].filter((i) => i.expected.length > 0);

  it("finds every expected need with the right sources", () => {
    const groups = heuristicAnalysis(items, [], mockModules);
    for (const [topic, meta] of Object.entries(REQUEST_TOPICS)) {
      const expected = items.filter((i) => i.expected.includes(topic as keyof typeof REQUEST_TOPICS)).map((i) => i.id).sort();
      const group = groups.find((g) => g.title === meta.label);
      expect(group, topic).toBeDefined();
      expect(group!.sources.map((s) => s.feedbackId).sort(), topic).toEqual(expected);
      expect(group!.kind, topic).toBe(meta.kind);
    }
  });
});

describe("RICE signals", () => {
  it("impact comes from the pain on the user side", async () => {
    const { impactFromSignals } = await import("@/app/evolutions/_lib/rice-signals");
    expect(impactFromSignals({ blocking: "blocking", frequency: "daily", breadth: "team" })).toBe(3);
    expect(impactFromSignals({ blocking: "workaround", frequency: "weekly", breadth: "team" })).toBe(1);
    expect(impactFromSignals({ blocking: "comfort", frequency: "occasional", breadth: "individual" })).toBe(0.25);
  });

  it("confidence comes from clarity, agreement and distinct companies", async () => {
    const { confidenceFromSignals, countCompanies } = await import("@/app/evolutions/_lib/rice-signals");
    expect(confidenceFromSignals({ clarity: "explicit", agreement: "same" }, 3)).toBe(1);
    expect(confidenceFromSignals({ clarity: "partial", agreement: "similar" }, 2)).toBe(0.8);
    expect(confidenceFromSignals({ clarity: "solution_only", agreement: "mixed" }, 5)).toBe(0.5);
    // Two people from the same company count once; webmails fall back to the name.
    expect(countCompanies([
      { authorEmail: "a@acme.fr", authorName: "A", feedbackId: "1" },
      { authorEmail: "b@acme.fr", authorName: "B", feedbackId: "2" },
      { authorEmail: "c@gmail.com", authorName: "C", feedbackId: "3" },
      { authorEmail: null, authorName: null, feedbackId: "4" },
    ])).toBe(3);
  });
});
