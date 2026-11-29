import { describe, expect, it } from "vitest";
import { mockModules } from "@/app/configuration/_lib/mock-modules";
import { buildBugAlert } from "@/app/issues/_lib/bug-alert-message";
import { heuristicTriage } from "@/app/issues/_lib/heuristic-triage";
import { simulatedEmails, simulatedReviews, simulatedTickets } from "@/app/issues/_lib/simulated-data";
import { decideTriage } from "@/app/issues/_lib/triage-rules";
import type { TriageResult } from "@/app/issues/_lib/triage-schema";
import type { Feedback } from "@/app/issues/_lib/types";

const featureByName = (name: string) => {
  const target = mockModules.find((m) => m.features.some((f) => f.name === name))!;
  return { module: target, feature: target.features.find((f) => f.name === name)! };
};

const bug = (partial: Partial<TriageResult>): TriageResult => ({
  feedbackId: "f1",
  isBug: true,
  bugSummary: "Quelque chose casse",
  moduleId: null,
  featureId: null,
  isBlocking: false,
  isFeatureRequest: false,
  isUsageQuestion: false,
  isOpinion: false,
  churnRisk: false,
  churnSignal: null,
  ...partial,
});

describe("decideTriage: what is critical is decided in code", () => {
  it("a blocking bug is critical whatever the feature", () => {
    const { module, feature } = featureByName("Export CSV"); // criticity 3
    const decision = decideTriage(bug({ moduleId: module.id, featureId: feature.id, isBlocking: true }), mockModules, 8);
    expect(decision).toMatchObject({ isCritical: true, criticalReason: "blocking" });
  });

  it("a non-blocking bug is critical when its feature reaches the threshold", () => {
    const sepa = featureByName("Prélèvement SEPA"); // 9
    const calendar = featureByName("Calendrier"); // 6
    expect(decideTriage(bug({ featureId: sepa.feature.id }), mockModules, 8)).toMatchObject({ isCritical: true, criticalReason: "criticity" });
    expect(decideTriage(bug({ featureId: calendar.feature.id }), mockModules, 8).isCritical).toBe(false);
    // "criticity > 5" from the first spec: the calendar becomes critical.
    expect(decideTriage(bug({ featureId: calendar.feature.id }), mockModules, 6).isCritical).toBe(true);
  });

  it("falls back on the module criticity when no feature is identified", () => {
    const projects = mockModules.find((m) => m.name === "Projets")!; // 9
    expect(decideTriage(bug({ moduleId: projects.id }), mockModules, 8)).toMatchObject({ isCritical: true, moduleId: projects.id, featureId: null });
  });

  it("takes the module from the feature and ignores ids outside the catalog", () => {
    const { module, feature } = featureByName("Calendrier");
    const other = mockModules.find((m) => m.name === "Projets")!;
    expect(decideTriage(bug({ moduleId: other.id, featureId: feature.id }), mockModules, 8).moduleId).toBe(module.id);
    expect(decideTriage(bug({ moduleId: "nope", featureId: "nope" }), mockModules, 8)).toMatchObject({ moduleId: null, featureId: null, isCritical: false });
  });

  it("keeps the natures, which add up, and the churn words only with a churn risk", () => {
    const decision = decideTriage(
      bug({ isBug: false, isFeatureRequest: true, isOpinion: true, churnRisk: true, churnSignal: "  Nous allons résilier.  " }),
      mockModules,
      8,
    );
    expect(decision).toMatchObject({ isFeatureRequest: true, isOpinion: true, isUsageQuestion: false, churnRisk: true, churnSignal: "Nous allons résilier." });
    expect(decideTriage(bug({ churnRisk: false, churnSignal: "rien" }), mockModules, 8).churnSignal).toBeNull();
  });

  it("drops bug fields on non-bugs and keeps the feature request flag", () => {
    const decision = decideTriage(bug({ isBug: false, isBlocking: true, isFeatureRequest: true }), mockModules, 8);
    expect(decision).toMatchObject({ isBug: false, isCritical: false, bugSummary: null, isBlocking: null, isFeatureRequest: true });
  });
});

describe("rule-based triage (without LLM key)", () => {
  const items = [
    ...simulatedReviews.map((r) => ({ id: r.id, subject: r.title, body: r.text, expected: r.expected })),
    ...simulatedTickets.map((t) => ({ id: t.id, subject: t.subject, body: t.message, expected: t.expected })),
    ...simulatedEmails.map((e) => ({ id: e.id, subject: e.subject, body: e.text, expected: e.expected })),
  ];

  it("gets bug yes/no right on at least 85 % of the demo data", () => {
    const right = items.filter((i) => heuristicTriage(i, mockModules).isBug === Boolean(i.expected.bug)).length;
    expect(right / items.length).toBeGreaterThanOrEqual(0.85);
  });

  it("finds the usage questions, the opinions and the churn risks of the demo", () => {
    const rate = (key: "usage" | "opinion" | "churn", got: (r: TriageResult) => boolean) =>
      items.filter((i) => got(heuristicTriage(i, mockModules)) === Boolean(i.expected[key])).length / items.length;
    expect(rate("usage", (r) => r.isUsageQuestion)).toBeGreaterThanOrEqual(0.9);
    expect(rate("opinion", (r) => r.isOpinion)).toBeGreaterThanOrEqual(0.85);
    expect(rate("churn", (r) => r.churnRisk)).toBeGreaterThanOrEqual(0.95);
    const churn = heuristicTriage(items.find((i) => i.id === "tp-25")!, mockModules);
    expect(churn).toMatchObject({ churnRisk: true, churnSignal: "Nous allons résilier à la fin du trimestre." });
  });

  it("flags the blocking outages of the demo", () => {
    for (const id of ["tp-02", "gg-01", "gg-03", "gg-04", "em-08"]) {
      const item = items.find((i) => i.id === id)!;
      expect(heuristicTriage(item, mockModules).isBlocking, id).toBe(true);
    }
  });
});

describe("dev-channel alert", () => {
  const feedback = {
    id: "f1",
    source: "trustpilot",
    authorName: "Julien <M.>",
    authorEmail: null,
    subject: "Page blanche",
    body: "Toute l'équipe est bloquée & rien ne s'affiche.",
    rating: 1,
    sourceUrl: "https://www.trustpilot.com/reviews/abc",
    bugSummary: "Page blanche à l'ouverture d'un projet",
  } as Feedback;

  it("says why the bug is critical and links to the original", () => {
    const message = buildBugAlert(feedback, { moduleName: "Projets", feature: null, reason: "blocking", threshold: 8, appUrl: "https://app.example.com/" });
    const json = JSON.stringify(message.blocks);
    expect(message.text).toContain("Bug critique · Projets : Page blanche à l'ouverture d'un projet");
    expect(json).toContain("Bloquant");
    expect(json).toContain("★☆☆☆☆");
    expect(json).toContain("https://www.trustpilot.com/reviews/abc");
    expect(json).toContain("https://app.example.com/topics");
    // Slack mrkdwn escaping.
    expect(json).toContain("Julien &lt;M.&gt;");
    expect(json).toContain("bloquée &amp; rien");
  });

  it("shows the criticity rule, and marks test alerts", () => {
    const message = buildBugAlert(
      { ...feedback, sourceUrl: null },
      { moduleName: "Abonnement et facturation", feature: { name: "Prélèvement SEPA", criticity: 9 }, reason: "criticity", threshold: 8, test: true },
    );
    expect(message.text.startsWith("[TEST]")).toBe(true);
    expect(JSON.stringify(message.blocks)).toContain("Criticité 9 ≥ 8");
    expect(message.blocks!.some((b) => (b as { type: string }).type === "actions")).toBe(false);
  });
});
