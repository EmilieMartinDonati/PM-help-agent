import "server-only";
import { createAdminClient, isAdminConfigured } from "@/lib/supabase/admin";
import { cleanStrategy, EMPTY_STRATEGY, type ProductStrategy } from "./strategy";

/* Supabase when configured, otherwise in memory (demo mode). */

const globalStore = globalThis as unknown as { __strategyStore?: ProductStrategy };

export async function getStrategy(): Promise<ProductStrategy> {
  if (!isAdminConfigured()) return globalStore.__strategyStore ?? EMPTY_STRATEGY;
  const { data, error } = await createAdminClient().from("product_strategy").select("*").maybeSingle();
  if (error) throw new Error(`Impossible de charger la stratégie : ${error.message}`);
  if (!data) return EMPTY_STRATEGY;
  return { strategy: data.strategy, periodStart: data.period_start?.slice(0, 7) ?? null, premiumDomains: data.premium_domains };
}

export async function saveStrategy(input: ProductStrategy): Promise<ProductStrategy> {
  const clean = cleanStrategy(input);
  if (!isAdminConfigured()) {
    globalStore.__strategyStore = clean;
    return clean;
  }
  const { error } = await createAdminClient()
    .from("product_strategy")
    .upsert({ id: true, strategy: clean.strategy, period_start: clean.periodStart ? `${clean.periodStart}-01` : null, premium_domains: clean.premiumDomains });
  if (error) throw new Error(error.message);
  return clean;
}
