import "server-only";
import {
  listEvolutions,
  memoryCorrections,
  memoryGroupings,
  type GroupingSnapshot,
} from "@/app/evolutions/_lib/store";
import { createAdminClient, isAdminConfigured } from "@/lib/supabase/admin";
import type { GroupingEntry, JournalEntry } from "./corrections-analysis";

/* Reads the two journals of the PO's decisions, newest first. */

const LIMIT = 2000;

export async function listCorrectionJournal(): Promise<JournalEntry[]> {
  if (!isAdminConfigured()) {
    const titles = new Map(
      (await listEvolutions()).map((e) => [e.id, e.title]),
    );
    return [...memoryCorrections()]
      .reverse()
      .slice(0, LIMIT)
      .map((c) => ({
        ...c,
        evolutionTitle: titles.get(c.evolutionId) ?? null,
        model: null,
      }));
  }
  const { data, error } = await createAdminClient()
    .from("rice_corrections")
    .select(
      "evolution_id, field, action, ai_value, previous_value, new_value, model, created_at, evolutions(topics(title))",
    )
    .order("created_at", { ascending: false })
    .limit(LIMIT);
  if (error)
    throw new Error(`Impossible de charger les corrections : ${error.message}`);
  return data.map((r) => ({
    evolutionId: r.evolution_id,
    evolutionTitle: (r.evolutions as unknown as { topics: { title: string } | null } | null)?.topics?.title ?? null,
    field: r.field,
    action: r.action,
    aiValue: r.ai_value,
    previousValue: r.previous_value,
    newValue: r.new_value,
    model: r.model,
    createdAt: r.created_at,
  }));
}

const brief = (snapshots: GroupingSnapshot[]) =>
  snapshots.map((s) => ({ title: s.title, requests: s.feedbackIds.length }));

export async function listGroupingJournal(): Promise<GroupingEntry[]> {
  if (!isAdminConfigured()) {
    return [...memoryGroupings()]
      .reverse()
      .map((g) => ({
        action: g.action,
        before: brief(g.before),
        after: brief(g.after),
        recomputed: g.recomputed,
        createdAt: g.createdAt,
      }));
  }
  const { data, error } = await createAdminClient()
    .from("grouping_corrections")
    .select("action, before, after, recomputed, created_at")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error)
    throw new Error(
      `Impossible de charger les regroupements : ${error.message}`,
    );
  return data.map((g) => ({
    action: g.action,
    before: brief((g.before as unknown as GroupingSnapshot[]) ?? []),
    after: brief((g.after as unknown as GroupingSnapshot[]) ?? []),
    recomputed: g.recomputed,
    createdAt: g.created_at,
  }));
}
