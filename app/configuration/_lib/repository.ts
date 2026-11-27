import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { mockModules } from "./mock-modules";
import type { Module } from "./types";

export type DataSource = "supabase" | "mock";

/** The Configuration data needs the URL, the publishable key and the secret key. */
export function isDatabaseConfigured(): boolean {
  return isSupabaseConfigured() && Boolean(process.env.SUPABASE_SECRET_KEY);
}

/** Modules with their features, ordered as in the form. Falls back to the mock data without Supabase. */
export async function getModules(): Promise<{ modules: Module[]; source: DataSource }> {
  if (!isDatabaseConfigured()) return { modules: mockModules, source: "mock" };

  const { data, error } = await createAdminClient()
    .from("modules")
    .select("id, name, description, criticity, last_update_date, features(id, name, description, criticity, last_update_date)")
    .order("position")
    .order("position", { referencedTable: "features" });

  if (error) throw new Error(`Impossible de charger les modules depuis Supabase : ${error.message}`);

  const modules = data.map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    criticity: row.criticity,
    lastUpdateDate: row.last_update_date,
    features: row.features.map((feature) => ({
      id: feature.id,
      name: feature.name,
      description: feature.description,
      criticity: feature.criticity,
      lastUpdateDate: feature.last_update_date,
    })),
  }));
  return { modules, source: "supabase" };
}

/** Replaces the whole configuration in one transaction (see `save_configuration` in the migration). */
export async function saveModules(modules: Module[]): Promise<void> {
  // Send only the known fields, in the shape the SQL function expects.
  const payload = modules.map((module) => ({
    id: module.id,
    name: module.name.trim(),
    description: module.description,
    criticity: Number(module.criticity),
    lastUpdateDate: module.lastUpdateDate,
    features: module.features.map((feature) => ({
      id: feature.id,
      name: feature.name.trim(),
      description: feature.description,
      criticity: Number(feature.criticity),
      lastUpdateDate: feature.lastUpdateDate,
    })),
  })) satisfies Json;

  const { error } = await createAdminClient().rpc("save_configuration", { payload });
  if (error) throw new Error(error.message);
}
