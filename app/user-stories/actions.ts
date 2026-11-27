"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { writeStories } from "./_lib/agent";
import { MAX_BODY } from "./_lib/plan";
import { deleteStory, setJob, setStoryStatus, updateStory } from "./_lib/store";

/* TODO once sign-in exists: check the user in these Server Functions. */

type Result = { ok: true } | { ok: false; error: string };
const uuid = z.uuid();

/** (Re)writes the stories of an evolution, in the background. */
export async function writeStoriesAction(evolutionId: string): Promise<Result> {
  if (!uuid.safeParse(evolutionId).success) return { ok: false, error: "Évolution inconnue." };
  await setJob(evolutionId, "pending");
  after(() => writeStories(evolutionId));
  revalidatePath("/user-stories");
  return { ok: true };
}

const storyInput = z.object({ body: z.string().trim().min(1).max(MAX_BODY), personaName: z.string().trim().min(1).max(80) });

export async function saveStoryAction(id: string, input: unknown): Promise<Result> {
  const parsed = storyInput.safeParse(input);
  if (!uuid.safeParse(id).success || !parsed.success) return { ok: false, error: "La story est vide." };
  try {
    await updateStory(id, parsed.data);
    revalidatePath("/user-stories");
    return { ok: true };
  } catch (error) {
    console.error("[user stories] save failed", error);
    return { ok: false, error: "L'enregistrement a échoué. Réessayez." };
  }
}

export async function deleteStoryAction(id: string): Promise<Result> {
  if (!uuid.safeParse(id).success) return { ok: false, error: "Story inconnue." };
  try {
    await deleteStory(id);
    revalidatePath("/user-stories");
    return { ok: true };
  } catch (error) {
    console.error("[user stories] delete failed", error);
    return { ok: false, error: "La suppression a échoué. Réessayez." };
  }
}

/** Validated by the product owner, or back to draft. (Synced is set by the Jira export, later.) */
export async function setStoryStatusAction(id: string, status: "draft" | "validated"): Promise<Result> {
  if (!uuid.safeParse(id).success || !["draft", "validated"].includes(status)) return { ok: false, error: "Statut inconnu." };
  try {
    await setStoryStatus(id, status);
    revalidatePath("/user-stories");
    return { ok: true };
  } catch (error) {
    console.error("[user stories] status failed", error);
    return { ok: false, error: "Le statut n'a pas été enregistré. Réessayez." };
  }
}
