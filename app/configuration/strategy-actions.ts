"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { alignEvolutions } from "@/app/evolutions/_lib/alignment";
import { MAX_PREMIUM_DOMAINS, MAX_STRATEGY_LENGTH, strategyVersion, type ProductStrategy } from "./_lib/strategy";
import { getStrategy, saveStrategy } from "./_lib/strategy-store";

/* TODO once sign-in exists: check the user. */

const input = z.object({
  strategy: z.string().max(MAX_STRATEGY_LENGTH).optional(),
  periodStart: z.string().regex(/^\d{4}-\d{2}$/).nullable().optional(),
  premiumDomains: z.array(z.string().max(253)).max(MAX_PREMIUM_DOMAINS).optional(),
});

export async function saveStrategyAction(patch: unknown): Promise<{ ok: true; value: ProductStrategy } | { ok: false; error: string }> {
  const parsed = input.safeParse(patch);
  if (!parsed.success) return { ok: false, error: "Valeurs invalides." };
  try {
    const current = await getStrategy();
    const value = await saveStrategy({ ...current, ...parsed.data });
    if (strategyVersion(value.strategy) !== strategyVersion(current.strategy)) {
      // A new strategy: re-judge the alignment of the evolutions, after the response.
      after(() => alignEvolutions().catch((error) => console.error("[evolutions alignment]", error)));
    }
    revalidatePath("/configuration/strategie");
    revalidatePath("/evolutions");
    return { ok: true, value };
  } catch (error) {
    console.error("[strategy]", error);
    return { ok: false, error: "L'enregistrement a échoué. Réessayez." };
  }
}
