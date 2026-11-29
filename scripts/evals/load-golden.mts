/** The golden dataset for the evaluation scripts: from Supabase when configured (as in the app), else the demo one. */
import { createClient } from "@supabase/supabase-js";
import { defaultGoldenDataset, type GoldenDataset } from "../../app/quality/_lib/golden/golden";
import { datasetFromRows } from "../../app/quality/_lib/golden/golden-rows";
import type { Database } from "../../lib/supabase/database.types";

export async function loadGolden(): Promise<{ dataset: GoldenDataset; from: string }> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (url && key) {
    const supabase = createClient<Database>(url, key, { auth: { persistSession: false } });
    const [needs, feedbacks] = await Promise.all([supabase.from("golden_evolutions").select("*"), supabase.from("golden_feedbacks").select("*")]);
    if (!needs.error && !feedbacks.error && (needs.data.length > 0 || feedbacks.data.length > 0)) {
      const { filled, ...dataset } = datasetFromRows(needs.data, feedbacks.data);
      void filled;
      return { dataset, from: "base Supabase" };
    }
  }
  return { dataset: defaultGoldenDataset(), from: "jeu de démo" };
}
