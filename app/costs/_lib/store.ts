import "server-only";
import { createAdminClient, isAdminConfigured } from "@/lib/supabase/admin";
import { memoryLlmCalls, type LlmCallRecord } from "@/lib/llm-usage";

/** LLM calls since a date, newest first. */
export async function listLlmCalls(sinceIso: string, limit = 20000): Promise<LlmCallRecord[]> {
  if (!isAdminConfigured()) return memoryLlmCalls().filter((c) => c.startedAt >= sinceIso).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const { data, error } = await createAdminClient()
    .from("llm_calls")
    .select("usage, model, started_at, finished_at, duration_ms, input_tokens, cached_input_tokens, output_tokens, success, error, metadata")
    .gte("started_at", sinceIso)
    .order("started_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Impossible de charger les appels LLM : ${error.message}`);
  return data.map((r) => ({
    usage: r.usage,
    model: r.model,
    startedAt: r.started_at,
    finishedAt: r.finished_at,
    durationMs: r.duration_ms,
    inputTokens: r.input_tokens,
    cachedInputTokens: r.cached_input_tokens,
    outputTokens: r.output_tokens,
    success: r.success,
    error: r.error,
    metadata: (r.metadata ?? {}) as LlmCallRecord["metadata"],
  }));
}
