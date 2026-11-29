/*
 * Provider rate limits (Groq free tier: 8 000 tokens per minute on
 * gpt-oss-20b). Two defenses, used by trackLlm:
 * - pacing: after each call, the response headers say how many tokens are
 *   left in the window; if fewer than the next call is likely to need, wait
 *   for the window to reset before sending it;
 * - on a 429 anyway, wait the time the provider asks for, then retry.
 * The SDK's own retries are off (maxRetries: 0): it retried after ~2 s, still
 * inside the window, and Groq answered with an empty generation
 * ("json_validate_failed") instead of a clean 429.
 * Groq does the same when a call is sent with too few tokens left in the
 * window: an empty generation, not a 429. It is handled like a 429 (wait for
 * the window to reset, retry). And the pacing remembers the size of each kind
 * of call (grouping, RICE…): they share the window of their model but not
 * their size.
 */

/** Longest wait accepted, per attempt: beyond it, the call fails as before. */
export const MAX_WAIT_MS = 65_000;
/** Retries after a rate limit (each one after the wait the provider asks for). */
export const MAX_RATE_LIMIT_RETRIES = 2;

/** "36.675s", "4m19.2s", "120ms", "2" (seconds) → milliseconds. */
export function parseDuration(text: string | null | undefined): number | null {
  if (!text) return null;
  const value = text.trim();
  if (/^\d+(\.\d+)?$/.test(value)) return Math.round(Number(value) * 1000);
  const re = /(\d+(?:\.\d+)?)(ms|h|m|s)/g;
  let total = 0;
  let matched = false;
  for (const [, n, unit] of value.matchAll(re)) {
    matched = true;
    total += Number(n) * (unit === "ms" ? 1 : unit === "s" ? 1000 : unit === "m" ? 60_000 : 3_600_000);
  }
  return matched ? Math.round(total) : null;
}

interface ApiErrorLike {
  statusCode?: number;
  responseBody?: string;
  responseHeaders?: Record<string, string>;
  message?: string;
  isRetryable?: boolean;
  errors?: unknown[];
}

/** The API errors inside an error (the SDK wraps its retries in a RetryError). */
function apiErrors(error: unknown): ApiErrorLike[] {
  const e = error as ApiErrorLike | null;
  if (!e || typeof e !== "object") return [];
  return [e, ...(Array.isArray(e.errors) ? (e.errors as ApiErrorLike[]) : [])];
}

/** Groq's "json_validate_failed" with nothing generated: the window ran out during the call. */
function emptyGeneration(e: ApiErrorLike): boolean {
  return e.statusCode === 400 && typeof e.responseBody === "string" && e.responseBody.includes("json_validate_failed") && /"failed_generation"\s*:\s*""/.test(e.responseBody);
}

/** OpenAI's 429 when the credit is spent: waiting changes nothing, it must fail at once. */
export function isQuotaExhausted(error: unknown): boolean {
  return apiErrors(error).some((e) => e.statusCode === 429 && typeof e.responseBody === "string" && e.responseBody.includes("insufficient_quota"));
}

/** A rate limit (or its empty-generation form): how long to wait before retrying. null = not a rate limit. */
export function rateLimitWaitMs(error: unknown): number | null {
  if (isQuotaExhausted(error)) return null;
  const limited = apiErrors(error).find((e) => e.statusCode === 429 || emptyGeneration(e));
  if (!limited) return null;
  const headers = limited.responseHeaders ?? {};
  return (
    parseDuration(headers["retry-after"]) ??
    parseDuration(headers["x-ratelimit-reset-tokens"]) ??
    parseDuration(/try again in ([\d.]+m?s|[\dm.]+s)/i.exec(limited.message ?? "")?.[1]) ??
    20_000
  );
}

/**
 * Groq's "json_validate_failed" with a generation: the model answered, but a
 * value breaks the schema (e.g. an enjeu commercial value put in the gravité
 * field). Random: worth one more try.
 */
export function isInvalidGeneration(error: unknown): boolean {
  return apiErrors(error).some(
    (e) => e.statusCode === 400 && typeof e.responseBody === "string" && e.responseBody.includes("json_validate_failed") && !emptyGeneration(e),
  );
}

/** A server error or a dropped connection, worth one retry after a short pause (not a rate limit). */
export function isTransient(error: unknown): boolean {
  if (isQuotaExhausted(error)) return false;
  return apiErrors(error).some((e) => e.statusCode === undefined ? false : e.statusCode >= 500) || (error as ApiErrorLike | null)?.isRetryable === true;
}

/* ---------- Pacing, per model ---------- */

interface Budget {
  /** Don't send before this time (ms). */
  notBefore: number;
  /** Tokens left in the window after the last call, and when the window resets (ms). */
  remaining: number | null;
  resetAt: number;
  /** Tokens of the last call of each kind (grouping, rice…): the next one is likely the same size. */
  need: Record<string, number>;
}
const globalStore = globalThis as unknown as { __llmBudgets?: Map<string, Partial<Budget>> };
const budgets = () => (globalStore.__llmBudgets ??= new Map<string, Partial<Budget>>());

/**
 * The budget of a model, completed: the map lives on globalThis and outlives
 * a hot reload, so it may hold budgets saved by an older version of this file.
 */
function budgetOf(model: string): Budget | undefined {
  const stored = budgets().get(model);
  if (!stored) return undefined;
  const budget: Budget = { notBefore: stored.notBefore ?? 0, remaining: stored.remaining ?? null, resetAt: stored.resetAt ?? 0, need: stored.need ?? {} };
  budgets().set(model, budget);
  return budget;
}

const newBudget = (): Budget => ({ notBefore: 0, remaining: null, resetAt: 0, need: {} });

/** After a call: what is left in the window, and the size of this kind of call. */
export function noteRateLimit(model: string, headers: Record<string, string> | undefined, tokensUsed: number, now = Date.now(), kind = "call"): void {
  const budget = budgetOf(model) ?? newBudget();
  if (tokensUsed) budget.need[kind] = tokensUsed;
  const remaining = Number(headers?.["x-ratelimit-remaining-tokens"]);
  const reset = parseDuration(headers?.["x-ratelimit-reset-tokens"]);
  if (headers?.["x-ratelimit-remaining-tokens"] !== undefined && Number.isFinite(remaining) && reset !== null) {
    budget.remaining = remaining;
    budget.resetAt = now + Math.min(reset, MAX_WAIT_MS);
  }
  budgets().set(model, budget);
}

/** After a 429: nothing goes to this model before the provider's delay. */
export function blockUntil(model: string, waitMs: number, now = Date.now()): void {
  const budget = budgetOf(model) ?? newBudget();
  budget.notBefore = Math.max(budget.notBefore, now + waitMs);
  budgets().set(model, budget);
}

/**
 * How long to wait before the next call of this kind to this model (0 = go):
 * until the window resets if it has fewer tokens left than such a call needs
 * (its last size; unknown kind: the largest one seen).
 */
export function waitBeforeCall(model: string, now = Date.now(), kind?: string): number {
  const budget = budgetOf(model);
  if (!budget) return 0;
  let wait = budget.notBefore - now;
  const sizes = Object.values(budget.need);
  const need = (kind !== undefined ? budget.need[kind] : undefined) ?? (sizes.length ? Math.max(...sizes) : 0);
  if (budget.remaining !== null && budget.resetAt > now && budget.remaining < need * 1.2) wait = Math.max(wait, budget.resetAt - now);
  return Math.max(0, wait);
}

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
