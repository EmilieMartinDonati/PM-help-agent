import "server-only";
import { createAdminClient, isAdminConfigured } from "@/lib/supabase/admin";
import type { NewStory } from "./plan";
import type { StoryStatus, UserStory, WritingJob, WritingStatus } from "./types";

/*
 * User stories, and where the agent is for each evolution (the stories_*
 * columns of evolutions). Supabase when configured, otherwise in memory (demo mode).
 */

interface MemoryStore {
  jobs: Map<string, WritingJob>;
  stories: UserStory[];
}
const globalStore = globalThis as unknown as { __storyStore2?: MemoryStore };
function memory(): MemoryStore {
  globalStore.__storyStore2 ??= { jobs: new Map(), stories: [] };
  return globalStore.__storyStore2;
}

/* ---------- Writing status ---------- */

export async function listJobs(): Promise<WritingJob[]> {
  if (!isAdminConfigured()) return [...memory().jobs.values()];
  const { data, error } = await createAdminClient().from("evolutions").select("id, stories_status, stories_error, stories_updated_at").not("stories_status", "is", null);
  if (error) throw new Error(`Impossible de charger l'état des user stories : ${error.message}`);
  return data.map((r) => ({ evolutionId: r.id, status: r.stories_status!, error: r.stories_error, updatedAt: r.stories_updated_at ?? new Date(0).toISOString() }));
}

export async function setJob(evolutionId: string, status: WritingStatus, error: string | null = null): Promise<void> {
  if (!isAdminConfigured()) {
    memory().jobs.set(evolutionId, { evolutionId, status, error, updatedAt: new Date().toISOString() });
    return;
  }
  const { error: dbError } = await createAdminClient()
    .from("evolutions")
    .update({ stories_status: status, stories_error: error, stories_updated_at: new Date().toISOString() })
    .eq("id", evolutionId);
  if (dbError) throw new Error(dbError.message);
}

/** Marks the evolution as being written, unless another run holds it. */
export async function claimJob(evolutionId: string, staleAfterMs = 5 * 60 * 1000): Promise<boolean> {
  const current = (await listJobs()).find((j) => j.evolutionId === evolutionId);
  if (current?.status === "running" && Date.now() - new Date(current.updatedAt).getTime() < staleAfterMs) return false;
  await setJob(evolutionId, "running");
  return true;
}

/* ---------- Stories ---------- */

type Row = { id: string; evolution_id: string; persona_id: string | null; persona_name: string; body: string; status: StoryStatus; hypothesis: boolean; po_edited: boolean; position: number; model: string | null; created_at: string };

const toStory = (r: Row): UserStory => ({
  id: r.id,
  evolutionId: r.evolution_id,
  personaId: r.persona_id,
  personaName: r.persona_name,
  body: r.body,
  status: r.status,
  hypothesis: r.hypothesis,
  poEdited: r.po_edited,
  position: r.position,
  model: r.model,
  createdAt: r.created_at,
});

export async function listStories(evolutionId?: string): Promise<UserStory[]> {
  if (!isAdminConfigured()) return memory().stories.filter((s) => !evolutionId || s.evolutionId === evolutionId).sort((a, b) => a.position - b.position);
  let query = createAdminClient().from("user_stories").select("id, evolution_id, persona_id, persona_name, body, status, hypothesis, po_edited, position, model, created_at").order("position");
  if (evolutionId) query = query.eq("evolution_id", evolutionId);
  const { data, error } = await query;
  if (error) throw new Error(`Impossible de charger les user stories : ${error.message}`);
  return data.map(toStory);
}

/** The new stories of an evolution replace the previous ones. */
export async function replaceStories(evolutionId: string, stories: NewStory[], model: string): Promise<void> {
  if (!isAdminConfigured()) {
    const now = new Date().toISOString();
    memory().stories = [
      ...memory().stories.filter((s) => s.evolutionId !== evolutionId),
      ...stories.map((s) => ({ ...s, id: crypto.randomUUID(), evolutionId, status: "draft" as const, poEdited: false, model, createdAt: now })),
    ];
    return;
  }
  const client = createAdminClient();
  const { error: deleteError } = await client.from("user_stories").delete().eq("evolution_id", evolutionId);
  if (deleteError) throw new Error(deleteError.message);
  if (stories.length === 0) return;
  const { error } = await client.from("user_stories").insert(
    stories.map((s) => ({ evolution_id: evolutionId, persona_id: s.personaId, persona_name: s.personaName, body: s.body, hypothesis: s.hypothesis, position: s.position, model })),
  );
  if (error) throw new Error(error.message);
}

export async function updateStory(id: string, patch: { body: string; personaName: string }): Promise<void> {
  if (!isAdminConfigured()) {
    const story = memory().stories.find((s) => s.id === id);
    if (!story) throw new Error("Story introuvable");
    Object.assign(story, { ...patch, poEdited: true });
    return;
  }
  const { error } = await createAdminClient().from("user_stories").update({ body: patch.body, persona_name: patch.personaName, po_edited: true }).eq("id", id);
  if (error) throw new Error(error.message);
}

export async function setStoryStatus(id: string, status: StoryStatus): Promise<void> {
  if (!isAdminConfigured()) {
    const story = memory().stories.find((s) => s.id === id);
    if (!story) throw new Error("Story introuvable");
    story.status = status;
    return;
  }
  const { error } = await createAdminClient().from("user_stories").update({ status }).eq("id", id);
  if (error) throw new Error(error.message);
}

export async function deleteStory(id: string): Promise<void> {
  if (!isAdminConfigured()) {
    memory().stories = memory().stories.filter((s) => s.id !== id);
    return;
  }
  const { error } = await createAdminClient().from("user_stories").delete().eq("id", id);
  if (error) throw new Error(error.message);
}
