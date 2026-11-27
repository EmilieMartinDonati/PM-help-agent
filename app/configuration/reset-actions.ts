"use server";

import { revalidatePath } from "next/cache";
import { isResetAllowed, RESET_GROUPS, resetDatabase, type ResetGroup } from "./_lib/reset";

/* TODO once sign-in exists: admins only. */

export async function resetDatabaseAction(groups: string[]): Promise<{ ok: true; emptied: string[] } | { ok: false; error: string }> {
  if (!isResetAllowed()) return { ok: false, error: "Réinitialisation désactivée en production (ALLOW_DB_RESET=true pour l'autoriser)." };
  const valid = [...new Set(groups)].filter((g): g is ResetGroup => g in RESET_GROUPS);
  if (valid.length === 0) return { ok: false, error: "Rien à vider." };
  try {
    const emptied = await resetDatabase(valid);
    console.warn(`[reset] tables vidées : ${emptied.join(", ")}`);
    revalidatePath("/", "layout");
    return { ok: true, emptied };
  } catch (error) {
    console.error("[reset] failed", error);
    return { ok: false, error: `La réinitialisation a échoué : ${error instanceof Error ? error.message : "erreur inconnue"}. Une partie des tables a pu être vidée.` };
  }
}
