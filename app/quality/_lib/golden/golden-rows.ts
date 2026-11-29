import type { Database, Json } from "@/lib/supabase/database.types";
import {
  computedExpected,
  type GoldenBug,
  type GoldenDataset,
  type GoldenFeedback,
  type GoldenNeed,
} from "./golden-types";

/* Database rows ↔ golden dataset. Pure: used by the app store and by the scripts. */

type NeedRow = Database["public"]["Tables"]["golden_evolutions"]["Row"];
type FeedbackRow = Database["public"]["Tables"]["golden_feedbacks"]["Row"];

export const needFromRow = (r: NeedRow): GoldenNeed => ({
  key: r.key,
  label: r.label,
  kind: r.kind,
  feature: r.feature,
  blocking: r.blocking,
  frequency: r.frequency,
  breadth: r.breadth,
  clarity: r.clarity,
  workaroundCost: r.workaround_cost ?? "none",
  businessStakes: r.business_stakes ?? "none",
  effortSize: r.effort_size,
  // null until filled (datasetFromRows): NaN marks it.
  expectedImpact:
    r.expected_impact === null ? Number.NaN : Number(r.expected_impact),
  expectedConfidence:
    r.expected_confidence === null ? Number.NaN : Number(r.expected_confidence),
  position: r.position,
});

export const needToRow = (n: GoldenNeed) => ({
  key: n.key,
  label: n.label,
  kind: n.kind,
  feature: n.feature,
  blocking: n.blocking,
  frequency: n.frequency,
  breadth: n.breadth,
  clarity: n.clarity,
  workaround_cost: n.workaroundCost,
  business_stakes: n.businessStakes,
  effort_size: n.effortSize,
  expected_impact: n.expectedImpact,
  expected_confidence: n.expectedConfidence,
  position: n.position,
});

function bugOf(value: Json | null): GoldenBug | null {
  const v = value as Partial<GoldenBug> | null;
  return v && typeof v.module === "string"
    ? {
        module: v.module,
        feature: typeof v.feature === "string" ? v.feature : null,
        blocking: Boolean(v.blocking),
      }
    : null;
}

export const feedbackFromRow = (r: FeedbackRow): GoldenFeedback => ({
  id: r.id,
  source: r.source,
  authorName: r.author_name,
  authorEmail: r.author_email,
  subject: r.subject,
  body: r.body,
  rating: r.rating,
  bug: bugOf(r.expected_bug),
  requests: r.expected_requests,
  usage: r.expected_usage,
  opinion: r.expected_opinion,
  churn: r.expected_churn,
  position: r.position,
});

export const feedbackToRow = (f: GoldenFeedback) => ({
  id: f.id,
  source: f.source,
  author_name: f.authorName,
  author_email: f.authorEmail,
  subject: f.subject,
  body: f.body,
  rating: f.rating,
  expected_bug: f.bug as unknown as Json,
  expected_requests: f.requests,
  expected_usage: f.usage,
  expected_opinion: f.opinion,
  expected_churn: f.churn,
  position: f.position,
});

export function datasetFromRows(
  needs: NeedRow[],
  feedbacks: FeedbackRow[],
): GoldenDataset & { filled: string[] } {
  const all = feedbacks
    .map(feedbackFromRow)
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
  const filled: string[] = [];
  const list = needs.map(needFromRow).map((n) => {
    if (!Number.isNaN(n.expectedImpact) && !Number.isNaN(n.expectedConfidence))
      return n;
    // Saved before the expected values existed: computed once with the rules in force, then kept.
    filled.push(n.key);
    const computed = computedExpected(n, all);
    return {
      ...n,
      expectedImpact: Number.isNaN(n.expectedImpact)
        ? computed.impact
        : n.expectedImpact,
      expectedConfidence: Number.isNaN(n.expectedConfidence)
        ? computed.confidence
        : n.expectedConfidence,
    };
  });
  return {
    needs: list.sort(
      (a, b) => a.position - b.position || a.label.localeCompare(b.label),
    ),
    feedbacks: all,
    filled,
  };
}
