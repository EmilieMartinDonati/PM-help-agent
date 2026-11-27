import "server-only";
import { createAdminClient, isAdminConfigured } from "@/lib/supabase/admin";
import { DEFAULT_PERSONAS, MAX_PERSONA_DESCRIPTION, MAX_PERSONA_NAME, MAX_PERSONAS, type Persona } from "./personas";

/* Personas: Supabase when configured, otherwise in memory (demo mode). */

const globalStore = globalThis as unknown as { __personas?: Persona[] };
function memory(): Persona[] {
  globalStore.__personas ??= DEFAULT_PERSONAS.map((p) => ({ ...p, id: crypto.randomUUID() }));
  return globalStore.__personas;
}

export class PersonaLimitError extends Error {}

function clean(input: { name: string; description: string }) {
  const name = input.name.trim().slice(0, MAX_PERSONA_NAME);
  if (!name) throw new PersonaLimitError("Le nom est obligatoire.");
  return { name, description: input.description.trim().slice(0, MAX_PERSONA_DESCRIPTION) };
}

export async function listPersonas(): Promise<Persona[]> {
  if (!isAdminConfigured()) return [...memory()].sort((a, b) => a.position - b.position);
  const { data, error } = await createAdminClient().from("personas").select("id, name, description, position").order("position").order("created_at");
  if (error) throw new Error(`Impossible de charger les personas : ${error.message}`);
  return data;
}

export async function createPersona(input: { name: string; description: string }): Promise<void> {
  const value = clean(input);
  const existing = await listPersonas();
  if (existing.length >= MAX_PERSONAS) throw new PersonaLimitError(`${MAX_PERSONAS} personas au maximum.`);
  const position = existing.reduce((max, p) => Math.max(max, p.position + 1), 0);
  if (!isAdminConfigured()) {
    memory().push({ id: crypto.randomUUID(), ...value, position });
    return;
  }
  const { error } = await createAdminClient().from("personas").insert({ ...value, position });
  if (error) throw new Error(error.message);
}

export async function updatePersona(id: string, input: { name: string; description: string }): Promise<void> {
  const value = clean(input);
  if (!isAdminConfigured()) {
    const persona = memory().find((p) => p.id === id);
    if (!persona) throw new Error("Persona introuvable");
    Object.assign(persona, value);
    return;
  }
  const { error } = await createAdminClient().from("personas").update(value).eq("id", id);
  if (error) throw new Error(error.message);
}

export async function deletePersona(id: string): Promise<void> {
  if (!isAdminConfigured()) {
    globalStore.__personas = memory().filter((p) => p.id !== id);
    return;
  }
  const { error } = await createAdminClient().from("personas").delete().eq("id", id);
  if (error) throw new Error(error.message);
}
