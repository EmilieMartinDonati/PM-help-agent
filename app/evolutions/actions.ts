"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { CORRECTABLE_FIELDS, isValidValue, type CorrectableField } from "./_lib/corrections";
import { estimateEvolutions, estimateWaiting, recomputeRice, type RecomputeResult } from "./_lib/regroup";
import { correctEvolution, mergeEvolutions, RegroupError, splitEvolution, updateEvolutionText, updateReach, updateStatus } from "./_lib/store";
import type { EvolutionStatus } from "./_lib/types";
import { writeStories } from "@/app/user-stories/_lib/agent";
import { listStories, setJob } from "@/app/user-stories/_lib/store";

/*
 * TODO once sign-in exists: check the user in these Server Functions.
 */

/** "Estimer": one evolution (its detail), or all those waiting (the banner). */
export async function estimateAction(id?: string): Promise<RecomputeResult> {
  if (id !== undefined && !z.uuid().safeParse(id).success) return { status: "failed", error: "Évolution introuvable." };
  try {
    const result = id ? await estimateEvolutions([id], "estimate") : await estimateWaiting();
    revalidatePath("/evolutions");
    revalidatePath("/topics");
    return result;
  } catch (error) {
    console.error("[evolutions estimate]", error);
    return { status: "failed", error: "L'estimation a échoué ; réessayez dans un instant." };
  }
}

/** The reach set by hand; null = back to the number of requests. */
export async function setReach(id: string, value: number | null): Promise<{ ok: boolean }> {
  const parsed = z.number().int().min(0).max(1_000_000).nullable().safeParse(value);
  if (!parsed.success || !z.uuid().safeParse(id).success) return { ok: false };
  try {
    await updateReach(id, parsed.data);
    revalidatePath("/evolutions");
    return { ok: true };
  } catch (error) {
    console.error("[evolutions] reach update failed", error);
    return { ok: false };
  }
}

const correction = z.discriminatedUnion("type", [
  z.object({ type: z.literal("edit"), field: z.enum(CORRECTABLE_FIELDS as [CorrectableField, ...CorrectableField[]]), value: z.string().max(20).nullable() }),
  z.object({ type: z.literal("review"), field: z.enum(CORRECTABLE_FIELDS as [CorrectableField, ...CorrectableField[]]), choice: z.enum(["keep", "accept_ai"]) }),
]);

/** The PO corrects a signal or the effort (value null = back to the AI), or answers "à revoir". */
export async function correctRice(id: string, change: z.input<typeof correction>): Promise<{ ok: boolean }> {
  const parsed = correction.safeParse(change);
  if (!parsed.success || !z.uuid().safeParse(id).success) return { ok: false };
  if (parsed.data.type === "edit" && parsed.data.value !== null && !isValidValue(parsed.data.field, parsed.data.value)) return { ok: false };
  try {
    const ok = await correctEvolution(id, parsed.data);
    revalidatePath("/evolutions");
    return { ok };
  } catch (error) {
    console.error("[evolutions] RICE correction failed", error);
    return { ok: false };
  }
}

const textInput = z.object({
  title: z.string().trim().min(1, "Le titre est obligatoire.").max(120),
  problem: z.string().trim().max(1000),
  summary: z.string().trim().max(2000),
});

/** The PO rewrites the title, the description or the summary. */
export async function setEvolutionText(id: string, text: z.input<typeof textInput>): Promise<{ ok: true } | { ok: false; error: string }> {
  const parsed = textInput.safeParse(text);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Texte invalide." };
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Évolution introuvable." };
  try {
    await updateEvolutionText(id, parsed.data);
    revalidatePath("/evolutions");
    return { ok: true };
  } catch (error) {
    console.error("[evolutions] text update failed", error);
    return { ok: false, error: "Le texte n'a pas été enregistré. Réessayez." };
  }
}

const STATUSES: EvolutionStatus[] = ["to_review", "accepted", "rejected", "shipped"];

export async function setStatus(id: string, status: EvolutionStatus): Promise<{ ok: boolean }> {
  if (!STATUSES.includes(status) || !z.uuid().safeParse(id).success) return { ok: false };
  try {
    await updateStatus(id, status);
    // Accepted: the agent writes its user stories, after the response.
    if (status === "accepted" && (await listStories(id)).length === 0) {
      await setJob(id, "pending");
      after(() => writeStories(id));
    }
    revalidatePath("/evolutions");
    revalidatePath("/user-stories");
    return { ok: true };
  } catch (error) {
    console.error("[evolutions] status update failed", error);
    return { ok: false };
  }
}

/* ---------- Split and merge ---------- */

export type RegroupResult = { ok: true; id: string; recompute: RecomputeResult | null } | { ok: false; error: string };

const FAILED = "L'opération a échoué. Réessayez.";
const feedbackId = z.string().min(1).max(100);

const splitInput = z.object({
  id: z.uuid(),
  title: z.string().trim().min(1, "Donnez un titre à la nouvelle évolution.").max(120),
  problem: z.string().trim().max(1000),
  feedbackIds: z.array(feedbackId).min(1, "Déplacez au moins une demande vers la nouvelle évolution.").max(500),
  original: z.object({ title: z.string().trim().min(1, "L'évolution d'origine doit garder un titre.").max(120), problem: z.string().trim().max(1000) }),
  recompute: z.boolean(),
});

/** Moves some requests to a new evolution; then, if asked, the RICE of both computed again by the LLM. */
export async function splitEvolutionAction(input: z.input<typeof splitInput>): Promise<RegroupResult> {
  const parsed = splitInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? FAILED };
  const { id, title, problem, feedbackIds, original, recompute } = parsed.data;
  try {
    const newId = await splitEvolution(id, { title, problem }, feedbackIds, recompute, original);
    const result = recompute ? await recomputeRice([id, newId]) : null;
    revalidatePath("/evolutions");
    return { ok: true, id: newId, recompute: result };
  } catch (error) {
    if (error instanceof RegroupError) return { ok: false, error: error.message };
    console.error("[evolutions] split failed", error);
    return { ok: false, error: FAILED };
  }
}

const mergeInput = z.object({
  keepId: z.uuid(),
  removeId: z.uuid(),
  title: z.string().trim().min(1, "Donnez un titre à l'évolution fusionnée.").max(120),
  problem: z.string().trim().max(1000),
  summary: z.string().trim().max(2000),
  /** Only the values the PO changed in the merge window: they win over the recomputed ones. */
  edits: z
    .object({
      reach: z.number().int().min(0).max(1_000_000).nullable().optional(),
      impact: z.string().max(10).optional(),
      confidence: z.string().max(10).optional(),
      effort: z.string().max(10).optional(),
      alignment: z.string().max(20).nullable().optional(),
    })
    .default({}),
  recompute: z.boolean(),
});

/** Merges the second evolution into the first; then the RICE computed again if asked, then the PO's values. */
export async function mergeEvolutionsAction(input: z.input<typeof mergeInput>): Promise<RegroupResult> {
  const parsed = mergeInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? FAILED };
  const { keepId, removeId, title, problem, summary, edits, recompute } = parsed.data;
  try {
    await mergeEvolutions(keepId, removeId, { title, problem, summary }, recompute);
    const result = recompute ? await recomputeRice([keepId]) : null;
    // After the recompute: corrections set on the new AI values, so they are not "à revoir" at once.
    if (edits.reach !== undefined) await updateReach(keepId, edits.reach);
    for (const field of ["impact", "confidence", "effort", "alignment"] as const) {
      const value = edits[field];
      if (value === undefined) continue;
      if (value !== null && !isValidValue(field, value)) continue;
      await correctEvolution(keepId, { type: "edit", field, value });
    }
    revalidatePath("/evolutions");
    return { ok: true, id: keepId, recompute: result };
  } catch (error) {
    if (error instanceof RegroupError) return { ok: false, error: error.message };
    console.error("[evolutions] merge failed", error);
    return { ok: false, error: FAILED };
  }
}
