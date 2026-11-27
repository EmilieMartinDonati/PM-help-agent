"use server";

import { revalidatePath } from "next/cache";
import { isDatabaseConfigured, saveModules } from "./_lib/repository";
import type { ConfigurationFormValues } from "./_lib/types";
import { validateConfiguration } from "./_lib/validation";

export type SaveConfigurationResult =
  | { ok: true; persisted: boolean }
  | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Saves the Configuration form.
 *
 * TODO once sign-in exists: check the user here. A Server Function can be
 * called by anyone who can reach the site, and this one writes with the
 * secret key.
 */
export async function saveConfiguration(values: ConfigurationFormValues): Promise<SaveConfigurationResult> {
  // Never trust the client: validate again on the server.
  if (!Array.isArray(values?.modules) || Object.keys(validateConfiguration(values)).length > 0) {
    return { ok: false, error: "Le formulaire contient des champs invalides." };
  }
  const ids = values.modules.flatMap((m) => [m.id, ...m.features.map((f) => f.id)]);
  if (!ids.every((id) => UUID.test(id))) {
    return { ok: false, error: "Identifiants invalides dans le formulaire." };
  }

  if (!isDatabaseConfigured()) {
    console.log("[configuration] Supabase non configuré, rien n'est enregistré.", values);
    return { ok: true, persisted: false };
  }

  try {
    await saveModules(values.modules);
  } catch (error) {
    console.error("[configuration] Échec de l'enregistrement", error);
    return { ok: false, error: "L'enregistrement a échoué. Réessayez." };
  }

  revalidatePath("/configuration/produit");
  return { ok: true, persisted: true };
}
