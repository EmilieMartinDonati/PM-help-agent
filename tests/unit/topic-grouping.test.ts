import { describe, expect, it } from "vitest";
import { mockModules } from "@/app/configuration/_lib/mock-modules";
import { planTopicGrouping } from "@/app/topics/_lib/grouping-plan";
import type { TopicGroup } from "@/app/topics/_lib/grouping-schema";
import { heuristicTopicGrouping } from "@/app/topics/_lib/heuristic-grouping";
import { dailyCounts, sortTopics } from "@/app/topics/_lib/sort";
import type { GroupingInput, Topic } from "@/app/topics/_lib/types";

const calendar = mockModules.flatMap((m) => m.features.map((f) => ({ module: m, feature: f }))).find((x) => x.feature.name === "Calendrier")!;
const input = (id: string, over: Partial<GroupingInput> = {}): GroupingInput => ({
  id, source: "email", subject: null, body: `Message ${id}.`, rating: null, bugSummary: null, moduleId: null, featureId: null, triagedAt: null, ...over,
});
const group = (over: Partial<TopicGroup>): TopicGroup => ({
  existingTopicId: null, title: "Sujet", problem: "Problème", summary: "Résumé", moduleId: null, featureId: null, confidence: "high", differences: null, sources: [], ...over,
});

describe("planTopicGrouping: the code checks what the model says", () => {
  const batch = [input("f1"), input("f2", { rating: 1 }), input("f3", { bugSummary: "Page blanche", moduleId: calendar.module.id, featureId: calendar.feature.id })];

  it("ignores ids outside the batch, unknown topics become new ones, duplicates on one topic merge", () => {
    const plan = planTopicGrouping(
      "usage",
      [
        group({ existingTopicId: "t1", sources: [{ feedbackId: "f1", quote: "q" }, { feedbackId: "zz", quote: "x" }] }),
        group({ existingTopicId: "t1", sources: [{ feedbackId: "f2", quote: "" }] }),
        group({ existingTopicId: "nope", title: "Nouveau", sources: [{ feedbackId: "f3", quote: "q3" }] }),
      ],
      { batch, existingIds: ["t1"], modules: mockModules },
    );
    expect(plan.updates).toHaveLength(1);
    expect(plan.updates[0]!.sources.map((s) => s.feedbackId)).toEqual(["f1", "f2"]);
    // An empty quote falls back on the message.
    expect(plan.updates[0]!.sources[1]!.quote).toBe("Message f2.");
    expect(plan.creates.map((c) => c.draft.title)).toEqual(["Nouveau"]);
  });

  it("a feedback the model left out gets its own topic, so nothing is lost", () => {
    const plan = planTopicGrouping("bug", [group({ sources: [{ feedbackId: "f1", quote: "q" }] })], { batch, existingIds: [], modules: mockModules });
    expect(plan.creates.flatMap((c) => c.sources.map((s) => s.feedbackId)).sort()).toEqual(["f1", "f2", "f3"]);
    // Bugs keep the triage's place when the grouping gives none.
    const own = plan.creates.find((c) => c.sources[0]!.feedbackId === "f3")!;
    expect(own.draft).toMatchObject({ title: "Page blanche", moduleId: calendar.module.id, featureId: calendar.feature.id });
  });

  it("the feature decides the module; opinions get a tone, from the rating if the model gave none", () => {
    const plan = planTopicGrouping(
      "opinion",
      [group({ moduleId: "wrong", featureId: calendar.feature.id, sources: [{ feedbackId: "f2", quote: "q" }, { feedbackId: "f1", quote: "q", tone: "positive" }] })],
      { batch: batch.slice(0, 2), existingIds: [], modules: mockModules },
    );
    expect(plan.creates[0]!.draft).toMatchObject({ moduleId: calendar.module.id, featureId: calendar.feature.id });
    expect(plan.creates[0]!.sources.map((s) => s.tone)).toEqual(["negative", "positive"]);
  });
});

describe("grouping without LLM", () => {
  it("bugs on the same feature make one topic, and join an existing one", () => {
    const bugs = [
      input("b1", { bugSummary: "Tâches la veille", moduleId: calendar.module.id, featureId: calendar.feature.id }),
      input("b2", { bugSummary: "Décalage d'un jour", moduleId: calendar.module.id, featureId: calendar.feature.id }),
    ];
    expect(heuristicTopicGrouping("bug", bugs, []).map((g) => g.sources.length)).toEqual([2]);
    const existing = [{ id: "t9", title: "Calendrier", problem: "", moduleId: calendar.module.id, featureId: calendar.feature.id }];
    expect(heuristicTopicGrouping("bug", bugs, existing)[0]!.existingTopicId).toBe("t9");
  });

  it("opinions by theme, with a tone", () => {
    const groups = heuristicTopicGrouping("opinion", [input("o1", { body: "Trop cher pour ce que c'est.", rating: 1 }), input("o2", { body: "Le support a répondu en 20 minutes, bravo." })], []);
    expect(groups.map((g) => [g.title, g.sources[0]!.tone])).toEqual([
      ["Rapport qualité-prix", "negative"],
      ["Qualité du support", "positive"],
    ]);
  });
});

describe("the Sujets list", () => {
  const topic = (id: string, over: Partial<Topic> & { last7?: number; total?: number }): Topic =>
    ({ id, critical: false, churnRisks: 0, stats: { last7Days: over.last7 ?? 0, requests: over.total ?? 1, lastRequestAt: null }, ...over }) as unknown as Topic;

  it("critical first, then churn risks, then this week's activity, then volume", () => {
    const sorted = sortTopics([topic("volume", { total: 9 }), topic("week", { last7: 2 }), topic("churn", { churnRisks: 1 }), topic("critical", { critical: true })]);
    expect(sorted.map((t) => t.id)).toEqual(["critical", "churn", "week", "volume"]);
  });

  it("counts feedbacks per day, oldest first", () => {
    const now = new Date("2026-11-29T12:00:00Z").getTime();
    expect(dailyCounts(["2026-11-29T08:00:00Z", "2026-11-29T09:00:00Z", "2026-11-27T12:00:00Z", "2026-09-01T00:00:00Z"], now, 3)).toEqual([1, 0, 2]);
  });
});

describe("one grouping call for every nature, requests included", () => {
  it("the requests' prompt and schema are the shared ones, with their own rules and a kind", async () => {
    const { groupingSystemPrompt, groupingOutputSchema } = await import("@/app/evolutions/_lib/analysis-llm");
    const { topicGroupingSystemPrompt } = await import("@/app/topics/_lib/grouping-llm");
    const { z } = await import("zod");
    expect(groupingSystemPrompt("consigne")).toBe(topicGroupingSystemPrompt("request", "consigne"));
    expect(groupingSystemPrompt()).toContain("already_exists");
    expect(topicGroupingSystemPrompt("bug")).not.toContain("already_exists");
    const json = JSON.stringify(z.toJSONSchema(groupingOutputSchema));
    expect(json).toContain("existingTopicId");
    expect(json).toContain("new_feature");
  });
});
