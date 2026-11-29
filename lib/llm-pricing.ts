/*
 * Price grid, in US dollars per million tokens. The cost of a call is
 * computed from it at display time (llm_calls stores tokens only).
 * Checked on PRICES_CHECKED_AT against Groq's announcements and price
 * trackers: update here when the provider changes its prices.
 */

export interface ModelPrice {
  input: number;
  /** Input tokens read from the provider's prompt cache; null = no cache discount. */
  cachedInput: number | null;
  output: number;
}

export const PRICES_CHECKED_AT = "2026-11-29";
export const PRICES_SOURCE =
  "Groq (blog « gpt-oss improvements, prompt caching and lower pricing ») et relevés de prix GroqCloud ; OpenAI : pages modèles et relevés de prix (GPT-6.1 Terra au tarif le plus haut relevé)";

/** Keyed by the label of lib/llm.ts: "provider/model". */
export const PRICES: Record<string, ModelPrice> = {
  "groq/openai/gpt-oss-20b": { input: 0.075, cachedInput: 0.0375, output: 0.3 },
  "groq/openai/gpt-oss-120b": { input: 0.15, cachedInput: 0.075, output: 0.6 },
  "groq/llama-3.3-70b-versatile": { input: 0.59, cachedInput: null, output: 0.79 },
  "groq/llama-3.1-8b-instant": { input: 0.05, cachedInput: null, output: 0.08 },
  "openai/gpt-6.1-terra": { input: 1, cachedInput: 0.05, output: 5 },
  "openai/gpt-6-luna": { input: 0.05, cachedInput: 0.005, output: 0.25 },
};

export interface TokenCounts {
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
}

/** Cost in dollars; null when the model is not in the grid. */
export function costOf(model: string, tokens: TokenCounts): number | null {
  const price = PRICES[model];
  if (!price) return null;
  const cached = Math.min(tokens.cachedInputTokens, tokens.inputTokens);
  const uncached = tokens.inputTokens - cached;
  return (uncached * price.input + cached * (price.cachedInput ?? price.input) + tokens.outputTokens * price.output) / 1_000_000;
}
