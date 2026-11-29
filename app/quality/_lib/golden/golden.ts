import type { EvolutionKind } from "@/app/evolutions/_lib/types";
import {
  GOLDEN_RICE,
  REQUEST_TOPICS,
  simulatedEmails,
  simulatedReviews,
  simulatedTickets,
  type ExpectedTriage,
  type RequestTopic,
} from "@/app/issues/_lib/simulated-data";

/*
 * The golden dataset the evaluations compare the agents with: reference
 * needs (expected signals and effort) and annotated feedbacks (expected bug
 * and requests). Stored in the database and edited in Qualité → Jeu de
 * référence; the demo data below is the default, loaded on first use.
 * Pure (no server-only): scripts and tests use it too.
 */

export * from "./golden-types";
import type { GoldenDataset, GoldenFeedback } from "./golden-types";

/** Expected impact and confidence of the demo needs, set with the rules v4 (kept as values from then on). */
const DEMO_EXPECTED: Record<
  RequestTopic,
  [impact: number, confidence: number]
> = {
  "export-excel-pdf": [1, 1],
  "mobile-app": [3, 1],
  "offline-mode": [1, 1],
  "teams-integration": [1, 1],
  "recurring-tasks": [2, 1],
  "gantt-critical-path": [1, 1],
  "notification-digest": [1, 1],
  "dark-mode": [0.5, 0.8],
  "import-tools": [1, 1],
  "calendar-sync": [1, 1],
  "automation-rules": [2, 1],
  "guest-permissions": [0.5, 0.8],
  "slack-integration": [1, 0.8],
};

const expectedOf = (e: ExpectedTriage) => ({
  bug: e.bug,
  requests: [...e.requests],
  usage: Boolean(e.usage),
  opinion: Boolean(e.opinion),
  churn: Boolean(e.churn),
});

/** The demo data, interleaved like real arrivals (a review, a ticket, an email…). */
export function defaultGoldenDataset(): GoldenDataset {
  const needs = (Object.keys(REQUEST_TOPICS) as RequestTopic[]).map(
    (key, position) => ({
      key,
      label: REQUEST_TOPICS[key].label,
      kind: REQUEST_TOPICS[key].kind as EvolutionKind,
      feature: REQUEST_TOPICS[key].feature,
      workaroundCost: "none" as const,
      businessStakes: "none" as const,
      ...GOLDEN_RICE[key],
      expectedImpact: DEMO_EXPECTED[key][0],
      expectedConfidence: DEMO_EXPECTED[key][1],
      position,
    }),
  );
  const lists: Omit<GoldenFeedback, "position">[][] = [
    simulatedReviews.map((r) => ({
      id: r.id,
      source: "trustpilot",
      authorName: r.name,
      authorEmail: null,
      subject: r.title,
      body: r.text,
      rating: r.stars,
      ...expectedOf(r.expected),
    })),
    simulatedTickets.map((t) => ({
      id: t.id,
      source: "gorgias",
      authorName: t.name,
      authorEmail: t.email,
      subject: t.subject,
      body: t.message,
      rating: null,
      ...expectedOf(t.expected),
    })),
    simulatedEmails.map((e) => ({
      id: e.id,
      source: "email",
      authorName: e.name,
      authorEmail: e.email,
      subject: e.subject,
      body: e.text,
      rating: null,
      ...expectedOf(e.expected),
    })),
  ];
  const feedbacks: GoldenFeedback[] = [];
  for (let i = 0; i < Math.max(...lists.map((l) => l.length)); i++)
    for (const list of lists)
      if (list[i]) feedbacks.push({ ...list[i]!, position: feedbacks.length });
  return { needs, feedbacks };
}
