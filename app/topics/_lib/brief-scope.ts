import type { GroupingInput } from "./types";

/*
 * Which existing topics the grouping call sees for a batch: those of the same
 * nature and of the batch's modules, plus the topics without a module (they
 * may match anything). Feedbacks without a module may match any topic: then
 * the most recently active topics of the nature are added too.
 * Pure, so the tests can check it.
 */

export interface BriefScope {
  /** Modules of the batch's feedbacks. */
  moduleIds: string[];
  /** A feedback without a module: add the most recent topics of the nature, whatever their module. */
  global: boolean;
}

export function briefScope(batch: Pick<GroupingInput, "moduleId">[]): BriefScope {
  const moduleIds = [...new Set(batch.map((f) => f.moduleId).filter((id): id is string => id !== null))];
  return { moduleIds, global: batch.some((f) => f.moduleId === null) };
}

/**
 * The topics to send, from the topics of one nature: in scope first (same
 * module or no module, most recent first, at most `max`), then, for feedbacks
 * without a module, the most recent of the others (at most `max` more).
 */
export function selectBriefs<T extends { id: string; moduleId: string | null; updatedAt: string }>(topics: T[], scope: BriefScope, max: number): T[] {
  const recent = [...topics].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const inScope = recent.filter((t) => t.moduleId === null || scope.moduleIds.includes(t.moduleId)).slice(0, max);
  if (!scope.global) return inScope;
  const taken = new Set(inScope.map((t) => t.id));
  return [...inScope, ...recent.filter((t) => !taken.has(t.id)).slice(0, max)];
}
