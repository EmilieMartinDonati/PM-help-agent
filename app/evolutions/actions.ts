"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { runEvolutionAnalysis, type AnalysisResult } from "./_lib/analysis";
import { CONFIDENCE_SCALE, EFFORT_SCALE, IMPACT_SCALE } from "./_lib/rice";
import { updateRiceField, updateStatus } from "./_lib/store";
import type { EvolutionStatus, RiceField } from "./_lib/types";
import { writeStories } from "@/app/user-stories/_lib/agent";
import { listStories, setJob } from "@/app/user-stories/_lib/store";

/*
 * TODO once sign-in exists: check the user in these Server Functions.
 */

export async function runAnalysis(): Promise<AnalysisResult> {
  const result = await runEvolutionAnalysis("manual");
  revalidatePath("/evolutions");
  return result;
}

const riceInput = z.discriminatedUnion("field", [
  z.object({ field: z.literal("reach"), value: z.number().int().min(0).max(1_000_000).nullable() }),
  z.object({ field: z.literal("impact"), value: z.number().refine((v) => IMPACT_SCALE.some((s) => s.value === v)) }),
  z.object({ field: z.literal("confidence"), value: z.number().refine((v) => CONFIDENCE_SCALE.some((s) => s.value === v)) }),
  z.object({ field: z.literal("effort"), value: z.number().refine((v) => EFFORT_SCALE.some((s) => s.value === v)) }),
]);

export async function setRiceField(id: string, field: RiceField, value: number | null): Promise<{ ok: boolean }> {
  const parsed = riceInput.safeParse({ field, value });
  if (!parsed.success || !z.uuid().safeParse(id).success) return { ok: false };
  try {
    await updateRiceField(id, parsed.data.field, parsed.data.value);
    revalidatePath("/evolutions");
    return { ok: true };
  } catch (error) {
    console.error("[evolutions] RICE update failed", error);
    return { ok: false };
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
