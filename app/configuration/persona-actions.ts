"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { MAX_PERSONA_DESCRIPTION, MAX_PERSONA_NAME } from "./_lib/personas";
import { createPersona, deletePersona, PersonaLimitError, updatePersona } from "./_lib/personas-store";

/* TODO once sign-in exists: check the user in these Server Functions. */

type Result = { ok: true } | { ok: false; error: string };

const personaInput = z.object({
  name: z.string().trim().min(1).max(MAX_PERSONA_NAME),
  description: z.string().max(MAX_PERSONA_DESCRIPTION),
});

async function run(action: () => Promise<void>): Promise<Result> {
  try {
    await action();
    revalidatePath("/configuration/personas");
    return { ok: true };
  } catch (error) {
    if (error instanceof PersonaLimitError) return { ok: false, error: error.message };
    console.error("[personas]", error);
    return { ok: false, error: "L'enregistrement a échoué. Réessayez." };
  }
}

export async function addPersona(input: unknown): Promise<Result> {
  const parsed = personaInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Le nom est obligatoire." };
  return run(() => createPersona(parsed.data));
}

export async function editPersona(id: string, input: unknown): Promise<Result> {
  const parsed = personaInput.safeParse(input);
  if (!parsed.success || !z.uuid().safeParse(id).success) return { ok: false, error: "Le nom est obligatoire." };
  return run(() => updatePersona(id, parsed.data));
}

export async function removePersona(id: string): Promise<Result> {
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Persona invalide." };
  return run(() => deletePersona(id));
}
