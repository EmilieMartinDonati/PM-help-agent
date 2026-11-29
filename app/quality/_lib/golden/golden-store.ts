import "server-only";
import { createAdminClient, isAdminConfigured } from "@/lib/supabase/admin";
import {
  defaultGoldenDataset,
  type GoldenDataset,
  type GoldenFeedback,
  type GoldenNeed,
} from "./golden";
import { datasetFromRows, feedbackToRow, needToRow } from "./golden-rows";

/*
 * The golden dataset: Supabase when configured, otherwise in memory (demo
 * mode). Both empty tables = the demo dataset is loaded on first read.
 */

const globalStore = globalThis as unknown as { __golden?: GoldenDataset };
const memory = () => (globalStore.__golden ??= defaultGoldenDataset());

async function seedDefaults(): Promise<GoldenDataset> {
  const dataset = defaultGoldenDataset();
  const client = createAdminClient();
  const needs = await client
    .from("golden_evolutions")
    .upsert(dataset.needs.map(needToRow), {
      onConflict: "key",
      ignoreDuplicates: true,
    });
  if (needs.error) throw new Error(needs.error.message);
  const feedbacks = await client
    .from("golden_feedbacks")
    .upsert(dataset.feedbacks.map(feedbackToRow), {
      onConflict: "id",
      ignoreDuplicates: true,
    });
  if (feedbacks.error) throw new Error(feedbacks.error.message);
  return dataset;
}

export async function getGoldenDataset(): Promise<GoldenDataset> {
  if (!isAdminConfigured()) return structuredClone(memory());
  const client = createAdminClient();
  const [needs, feedbacks] = await Promise.all([
    client.from("golden_evolutions").select("*"),
    client.from("golden_feedbacks").select("*"),
  ]);
  if (needs.error)
    throw new Error(
      `Impossible de charger le jeu de référence : ${needs.error.message}`,
    );
  if (feedbacks.error)
    throw new Error(
      `Impossible de charger le jeu de référence : ${feedbacks.error.message}`,
    );
  if (needs.data.length === 0 && feedbacks.data.length === 0)
    return seedDefaults();
  const { filled, ...dataset } = datasetFromRows(needs.data, feedbacks.data);
  if (filled.length) {
    // Freeze them: from now on a change of the rules no longer moves the reference.
    const { error } = await client
      .from("golden_evolutions")
      .upsert(
        dataset.needs.filter((n) => filled.includes(n.key)).map(needToRow),
        { onConflict: "key" },
      );
    if (error)
      console.error("[golden] expected values not saved", error.message);
  }
  return dataset;
}

/** Creates or updates a need. Its key never changes: the feedbacks point to it. */
export async function saveNeed(need: GoldenNeed): Promise<void> {
  if (!isAdminConfigured()) {
    const store = memory();
    store.needs = [...store.needs.filter((n) => n.key !== need.key), need].sort(
      (a, b) => a.position - b.position,
    );
    return;
  }
  const client = createAdminClient();
  const { error } = await client
    .from("golden_evolutions")
    .upsert(needToRow(need), { onConflict: "key" });
  if (error) throw new Error(error.message);
}

/** Deletes a need and removes it from the feedbacks that asked for it. */
export async function deleteNeed(key: string): Promise<void> {
  if (!isAdminConfigured()) {
    const store = memory();
    store.needs = store.needs.filter((n) => n.key !== key);
    for (const f of store.feedbacks)
      f.requests = f.requests.filter((k) => k !== key);
    return;
  }
  const client = createAdminClient();
  const { data, error: readError } = await client
    .from("golden_feedbacks")
    .select("id, expected_requests")
    .contains("expected_requests", [key]);
  if (readError) throw new Error(readError.message);
  for (const row of data) {
    const { error } = await client
      .from("golden_feedbacks")
      .update({
        expected_requests: row.expected_requests.filter((k) => k !== key),
      })
      .eq("id", row.id);
    if (error) throw new Error(error.message);
  }
  const { error } = await client
    .from("golden_evolutions")
    .delete()
    .eq("key", key);
  if (error) throw new Error(error.message);
}

export async function saveFeedback(feedback: GoldenFeedback): Promise<void> {
  if (!isAdminConfigured()) {
    const store = memory();
    store.feedbacks = [
      ...store.feedbacks.filter((f) => f.id !== feedback.id),
      feedback,
    ].sort((a, b) => a.position - b.position);
    return;
  }
  const { error } = await createAdminClient()
    .from("golden_feedbacks")
    .upsert(feedbackToRow(feedback), { onConflict: "id" });
  if (error) throw new Error(error.message);
}

export async function deleteFeedback(id: string): Promise<void> {
  if (!isAdminConfigured()) {
    memory().feedbacks = memory().feedbacks.filter((f) => f.id !== id);
    return;
  }
  const { error } = await createAdminClient()
    .from("golden_feedbacks")
    .delete()
    .eq("id", id);
  if (error) throw new Error(error.message);
}

/** Back to the demo dataset: everything written by hand is lost. */
export async function resetGoldenDataset(): Promise<void> {
  if (!isAdminConfigured()) {
    globalStore.__golden = defaultGoldenDataset();
    return;
  }
  const client = createAdminClient();
  const feedbacks = await client
    .from("golden_feedbacks")
    .delete()
    .not("id", "is", null);
  if (feedbacks.error) throw new Error(feedbacks.error.message);
  const needs = await client
    .from("golden_evolutions")
    .delete()
    .not("key", "is", null);
  if (needs.error) throw new Error(needs.error.message);
  await seedDefaults();
}
