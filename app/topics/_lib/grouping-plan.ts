import type { Module } from "@/app/configuration/_lib/types";
import type { GroupingConfidence } from "@/app/evolutions/_lib/types";
import type { TopicGroup } from "./grouping-schema";
import type { GroupedNature, GroupingInput, Tone } from "./types";

/*
 * Turns the grouping answer (LLM or keywords) into what we store, checking
 * everything the model could get wrong: ids outside the batch or the
 * catalog, unknown topics, feedbacks left out. Pure, tested on its own.
 */

export interface PlannedSource {
  feedbackId: string;
  quote: string;
  tone: Tone | null;
}

export interface TopicDraft {
  nature: GroupedNature;
  title: string;
  problem: string;
  summary: string;
  moduleId: string | null;
  featureId: string | null;
  groupingConfidence: GroupingConfidence;
  groupingDifferences: string | null;
}

export interface TopicPlan {
  creates: { draft: TopicDraft; sources: PlannedSource[] }[];
  updates: { id: string; summary: string | null; groupingConfidence: GroupingConfidence; groupingDifferences: string | null; sources: PlannedSource[] }[];
}

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

/** The first sentence of a message, for a topic made of a single feedback. */
export function firstSentence(text: string): string {
  const flat = text.replace(/^(bonjour|salut|hello)[ ,!]*/i, "").replace(/\s+/g, " ").trim();
  return clip(flat.split(/(?<=[.!?])\s/)[0] ?? flat, 90);
}

export function toneFromRating(rating: number | null): Tone | null {
  if (rating === null) return null;
  return rating >= 4 ? "positive" : rating <= 2 ? "negative" : "mixed";
}

function placeIn(modules: Module[], moduleId: string | null, featureId: string | null) {
  const featureModule = modules.find((m) => m.features.some((f) => f.id === featureId));
  if (featureModule) return { moduleId: featureModule.id, featureId };
  return { moduleId: modules.some((m) => m.id === moduleId) ? moduleId : null, featureId: null };
}

export function planTopicGrouping(
  nature: GroupedNature,
  groups: TopicGroup[],
  context: { batch: GroupingInput[]; existingIds: string[]; modules: Module[] },
): TopicPlan {
  const byId = new Map(context.batch.map((f) => [f.id, f]));
  const existing = new Set(context.existingIds);
  const plan: TopicPlan = { creates: [], updates: [] };
  const placed = new Set<string>();

  const sourcesOf = (group: TopicGroup): PlannedSource[] => {
    const seen = new Set<string>();
    return group.sources.flatMap((s) => {
      const feedback = byId.get(s.feedbackId);
      if (!feedback || seen.has(s.feedbackId)) return [];
      seen.add(s.feedbackId);
      placed.add(s.feedbackId);
      const quote = s.quote?.trim() || clip(feedback.body.replace(/\s+/g, " ").trim(), 160);
      const tone = nature === "opinion" ? (s.tone ?? toneFromRating(feedback.rating) ?? "mixed") : null;
      return [{ feedbackId: s.feedbackId, quote: clip(quote, 400), tone }];
    });
  };

  for (const group of groups) {
    const sources = sourcesOf(group);
    if (sources.length === 0) continue;
    const confidence = group.confidence ?? "medium";
    const differences = sources.length > 1 ? group.differences?.trim() || null : null;

    if (group.existingTopicId && existing.has(group.existingTopicId)) {
      const update = plan.updates.find((u) => u.id === group.existingTopicId);
      if (update) {
        for (const s of sources) if (!update.sources.some((x) => x.feedbackId === s.feedbackId)) update.sources.push(s);
      } else {
        plan.updates.push({ id: group.existingTopicId, summary: group.summary?.trim() || null, groupingConfidence: confidence, groupingDifferences: differences, sources });
      }
      continue;
    }

    const first = byId.get(sources[0]!.feedbackId)!;
    // Bugs: the triage already placed them; the grouping may only refine it.
    const place = placeIn(context.modules, group.moduleId ?? (nature === "bug" ? first.moduleId : null), group.featureId ?? (nature === "bug" ? first.featureId : null));
    const fallback = first.bugSummary ?? first.subject ?? firstSentence(first.body);
    plan.creates.push({
      draft: {
        nature,
        title: clip(group.title?.trim() || fallback, 120),
        problem: clip(group.problem?.trim() || fallback, 300),
        summary: clip(group.summary?.trim() ?? "", 600),
        ...place,
        groupingConfidence: confidence,
        groupingDifferences: differences,
      },
      sources,
    });
  }

  // Left out by the model: each becomes its own topic, so nothing is lost.
  for (const feedback of context.batch) {
    if (placed.has(feedback.id)) continue;
    const title = feedback.bugSummary ?? feedback.subject ?? firstSentence(feedback.body);
    plan.creates.push({
      draft: {
        nature,
        title: clip(title, 120),
        problem: clip(nature === "bug" ? title : firstSentence(feedback.body), 300),
        summary: "",
        ...placeIn(context.modules, feedback.moduleId, feedback.featureId),
        groupingConfidence: "high",
        groupingDifferences: null,
      },
      sources: [{ feedbackId: feedback.id, quote: clip(feedback.body.replace(/\s+/g, " ").trim(), 160), tone: nature === "opinion" ? (toneFromRating(feedback.rating) ?? "mixed") : null }],
    });
  }
  return plan;
}
