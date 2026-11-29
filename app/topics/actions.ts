"use server";

import { revalidatePath } from "next/cache";
import { runEvolutionAnalysis } from "@/app/evolutions/_lib/analysis";
import { triagePending } from "@/app/issues/_lib/triage";
import { groupAllNatures } from "./_lib/grouping";

export type RegroupResult = { ok: true; grouped: number; created: number } | { ok: false; error: string };

/** The "Regrouper" button: everything waiting, bugs included (without the 5-minute wait), and the requests into evolutions (not estimated). */
export async function regroupTopics(): Promise<RegroupResult> {
  try {
    await triagePending();
    const stats = await groupAllNatures({ force: true });
    const requests = await runEvolutionAnalysis("manual");
    revalidatePath("/topics");
    revalidatePath("/evolutions");
    const failed = stats.find((s) => s.error) ?? (requests.status === "failed" ? { error: requests.error ?? "Le regroupement des demandes a échoué." } : null);
    const grouped = stats.reduce((n, s) => n + s.grouped, 0) + (requests.status === "already_running" ? 0 : requests.feedbacksProcessed);
    const created = stats.reduce((n, s) => n + s.created, 0) + (requests.status === "already_running" ? 0 : requests.evolutionsCreated);
    if (failed && grouped === 0) return { ok: false, error: failed.error! };
    return { ok: true, grouped, created };
  } catch (error) {
    console.error("[topics regroup]", error);
    return { ok: false, error: "Le regroupement a échoué. Réessayez dans un instant." };
  }
}
