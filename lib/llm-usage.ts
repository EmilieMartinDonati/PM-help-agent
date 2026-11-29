import { AsyncLocalStorage } from "node:async_hooks";
import { createClient } from "@supabase/supabase-js";
import type { LanguageModelUsage } from "ai";
import type { Database, Json } from "@/lib/supabase/database.types";

/*
 * Tracing of LLM calls. Every call goes through trackLlm, a decorator around
 * the call: it measures the duration, reads the token usage, and records one
 * row in llm_calls, success or failure. Recording never breaks the call.
 *
 *   const { output, usage } = await trackLlm({ usage: "triage", model: resolved.label, metadata: { items: 20 } }, () =>
 *     generateText({ … }),
 *   );
 *
 * It also handles the provider's rate limits (llm-rate-limit.ts): it waits
 * before a call when the token window is nearly spent, and after a 429 it
 * waits the delay asked for and retries. Each attempt is one row, so a
 * rate-limited attempt shows in the Coûts tab as a failure.
 *
 * withLlmScope re-labels the calls made inside it (an evaluation replays the
 * triage: its calls are "eval_triage", not "triage").
 *
 * Not server-only, so scripts (evaluations) record their calls too; it only
 * runs on the server (secret key from the environment).
 */

export * from "./llm-usage-shared";
import type { LlmCallContext, LlmCallRecord, LlmUsageKind } from "./llm-usage-shared";
import { blockUntil, isInvalidGeneration, isTransient, MAX_RATE_LIMIT_RETRIES, MAX_WAIT_MS, noteRateLimit, rateLimitWaitMs, sleep, waitBeforeCall } from "./llm-rate-limit";

const scope = new AsyncLocalStorage<{ usage: LlmUsageKind; metadata?: Record<string, Json> }>();

/** Runs fn with its LLM calls recorded under another usage (evaluations). */
export function withLlmScope<T>(usage: LlmUsageKind, fn: () => Promise<T>, metadata?: Record<string, Json>): Promise<T> {
  return scope.run({ usage, metadata }, fn);
}

/* ---------- Recording ---------- */

const globalStore = globalThis as unknown as { __llmCalls?: LlmCallRecord[] };
/** Demo mode (no Supabase): the last calls, in memory. */
export const memoryLlmCalls = () => (globalStore.__llmCalls ??= []);
const MEMORY_LIMIT = 2000;

let client: ReturnType<typeof createClient<Database>> | null | undefined;
function database() {
  if (client === undefined) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SECRET_KEY;
    client = typeof window === "undefined" && url && key ? createClient<Database>(url, key, { auth: { persistSession: false } }) : null;
  }
  return client;
}

async function record(call: LlmCallRecord): Promise<void> {
  const db = database();
  if (!db) {
    const calls = memoryLlmCalls();
    calls.push(call);
    if (calls.length > MEMORY_LIMIT) calls.splice(0, calls.length - MEMORY_LIMIT);
    return;
  }
  const { error } = await db.from("llm_calls").insert({
    usage: call.usage,
    model: call.model,
    started_at: call.startedAt,
    finished_at: call.finishedAt,
    duration_ms: call.durationMs,
    input_tokens: call.inputTokens,
    cached_input_tokens: call.cachedInputTokens,
    output_tokens: call.outputTokens,
    success: call.success,
    error: call.error,
    metadata: call.metadata,
  });
  if (error) throw new Error(error.message);
}

/* ---------- The decorator ---------- */

type WithUsage = { usage: LanguageModelUsage; response?: { headers?: Record<string, string> } };

/** Error text worth keeping: short, no stack. */
function describe(error: unknown): string {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return message.slice(0, 500);
}

export async function trackLlm<R extends WithUsage>(context: LlmCallContext, call: () => Promise<R>): Promise<R> {
  const outer = scope.getStore();
  const save = (row: LlmCallRecord) =>
    record(row).catch((error) => console.error("[llm usage] call not recorded", error instanceof Error ? error.message : error));

  let rateLimited = 0;
  let transientRetried = false;
  for (let attempt = 1; ; attempt++) {
    const wait = waitBeforeCall(context.model, Date.now(), context.usage);
    if (wait > 0) {
      console.log(`[llm] ${context.model} : quota de tokens presque épuisé, attente ${Math.ceil(wait / 1000)} s`);
      await sleep(wait);
    }

    const started = Date.now();
    const base = {
      usage: outer?.usage ?? context.usage,
      model: context.model,
      startedAt: new Date(started).toISOString(),
      metadata: {
        ...(outer && outer.usage !== context.usage ? { calledAs: context.usage } : {}),
        ...context.metadata,
        ...outer?.metadata,
        ...(attempt > 1 ? { attempt } : {}),
      },
    };

    try {
      const result = await call();
      const finished = Date.now();
      const inputTokens = result.usage.inputTokens ?? 0;
      const outputTokens = result.usage.outputTokens ?? 0;
      noteRateLimit(context.model, result.response?.headers, inputTokens + outputTokens, Date.now(), context.usage);
      await save({
        ...base,
        finishedAt: new Date(finished).toISOString(),
        durationMs: finished - started,
        inputTokens,
        cachedInputTokens: result.usage.inputTokenDetails?.cacheReadTokens ?? 0,
        outputTokens,
        success: true,
        error: null,
      });
      return result;
    } catch (error) {
      const finished = Date.now();
      // A failed call may still have used tokens, but the SDK does not give them back: 0.
      await save({ ...base, finishedAt: new Date(finished).toISOString(), durationMs: finished - started, inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, success: false, error: describe(error) });

      const limitWait = rateLimitWaitMs(error);
      if (limitWait !== null && rateLimited < MAX_RATE_LIMIT_RETRIES && limitWait <= MAX_WAIT_MS) {
        rateLimited++;
        // A small margin: the window must really be reset.
        blockUntil(context.model, limitWait + 500);
        console.log(`[llm] ${context.model} : quota de tokens atteint (limite de débit ou réponse vide), nouvel essai dans ${Math.ceil((limitWait + 500) / 1000)} s`);
        continue;
      }
      // A server error, or an answer that breaks the schema: one more try (not more, it costs tokens).
      if (limitWait === null && !transientRetried && (isTransient(error) || isInvalidGeneration(error))) {
        transientRetried = true;
        if (isInvalidGeneration(error)) console.log(`[llm] ${context.model} : réponse hors schéma, nouvel essai`);
        await sleep(2000);
        continue;
      }
      throw error;
    }
  }
}
