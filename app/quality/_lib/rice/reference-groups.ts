import type { Module } from "@/app/configuration/_lib/types";
import type { AnalysisInput } from "@/app/evolutions/_lib/analysis-llm";
import type { Group } from "@/app/evolutions/_lib/analysis-schema";
import { countCompanies } from "@/app/evolutions/_lib/rice-signals";
import type { GoldenDataset, GoldenNeed } from "../golden/golden";

/*
 * The needs of the reference set as perfect groups: each need with exactly
 * the feedbacks annotated as asking for it. The RICE and effort evaluations
 * start from them, so a grouping mistake never weighs on their measure.
 */

/** Characters of a message kept as the "extract" of a request (the grouping call's quote). */
const QUOTE_CHARS = 200;

export interface ReferenceGroup {
  need: GoldenNeed;
  group: Group;
  /** Distinct companies asking, as production counts them. */
  companies: number;
}

export function referenceGroups(dataset: GoldenDataset, modules: Module[]): { groups: ReferenceGroup[]; feedbacks: AnalysisInput[] } {
  const features = modules.flatMap((m) => m.features.map((f) => ({ ...f, moduleId: m.id })));
  const groups: ReferenceGroup[] = [];
  for (const need of dataset.needs) {
    const asking = dataset.feedbacks.filter((f) => f.requests.includes(need.key));
    if (asking.length === 0) continue;
    const feature = need.feature ? features.find((f) => f.name === need.feature) : undefined;
    groups.push({
      need,
      companies: countCompanies(asking.map((f) => ({ authorEmail: f.authorEmail, authorName: f.authorName, feedbackId: f.id }))),
      group: {
        existingEvolutionId: null,
        title: need.label,
        problem: "",
        summary: "",
        kind: need.kind,
        moduleId: feature?.moduleId ?? null,
        featureId: feature?.id ?? null,
        confidence: "high",
        differences: null,
        sources: asking.map((f) => ({ feedbackId: f.id, quote: `${f.subject ? `${f.subject} — ` : ""}${f.body}`.slice(0, QUOTE_CHARS) })),
      },
    });
  }
  const feedbacks = dataset.feedbacks
    .filter((f) => f.requests.length > 0)
    .map((f) => ({ id: f.id, source: f.source, subject: f.subject, body: f.body }));
  return { groups, feedbacks };
}

/** Like "Estimer": a few evolutions per call. */
export const REFERENCE_BATCH = 8;

export function batches<T>(list: T[], size = REFERENCE_BATCH): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}
