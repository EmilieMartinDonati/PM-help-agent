import { describe, expect, it } from "vitest";
import { isInvalidGeneration, noteRateLimit, parseDuration, rateLimitWaitMs, waitBeforeCall } from "@/lib/llm-rate-limit";
import { memoryLlmCalls, trackLlm } from "@/lib/llm-usage";

const usage = { inputTokens: 10, outputTokens: 5, totalTokens: 15, inputTokenDetails: { noCacheTokens: 10, cacheReadTokens: 0, cacheWriteTokens: 0 }, outputTokenDetails: { textTokens: 5, reasoningTokens: 0 } };
const rateLimit = (retryAfter: string) =>
  Object.assign(new Error("Rate limit reached for model `openai/gpt-oss-20b` … Please try again in 36.675s."), { statusCode: 429, responseHeaders: { "retry-after": retryAfter }, isRetryable: true });

describe("rate limits", () => {
  it("reads Groq's durations", () => {
    expect(parseDuration("36.675s")).toBe(36675);
    expect(parseDuration("4m19.2s")).toBe(259200);
    expect(parseDuration("120ms")).toBe(120);
    expect(parseDuration("2")).toBe(2000);
    expect(parseDuration("")).toBeNull();
  });

  it("finds the wait in a 429, even wrapped in the SDK's RetryError", () => {
    expect(rateLimitWaitMs(rateLimit("37"))).toBe(37000);
    const noHeader = Object.assign(new Error("Please try again in 36.675s."), { statusCode: 429 });
    expect(rateLimitWaitMs(noHeader)).toBe(36675);
    expect(rateLimitWaitMs({ errors: [rateLimit("5"), { statusCode: 400 }] })).toBe(5000);
    expect(rateLimitWaitMs(Object.assign(new Error("bad"), { statusCode: 400 }))).toBeNull();
  });

  it("treats Groq's empty generation (window spent during the call) as a rate limit, not a real bad JSON", () => {
    const body = (generated: string) =>
      `{"error":{"message":"Failed to validate JSON.","type":"invalid_request_error","code":"json_validate_failed","failed_generation":${JSON.stringify(generated)}}}`;
    const empty = Object.assign(new Error("Failed to validate JSON"), { statusCode: 400, responseBody: body(""), responseHeaders: { "x-ratelimit-reset-tokens": "33.284s" } });
    expect(rateLimitWaitMs(empty)).toBe(33284);
    const real = Object.assign(new Error("Failed to validate JSON"), { statusCode: 400, responseBody: body('{"groups": [ {"title": 3'), responseHeaders: {} });
    expect(rateLimitWaitMs(real)).toBeNull();
    expect(isInvalidGeneration(real)).toBe(true);
    expect(isInvalidGeneration(empty)).toBe(false);
  });

  it("trackLlm tries once more when the answer breaks the schema, not twice", async () => {
    const invalid = () =>
      Object.assign(new Error("Generated JSON does not match the expected schema."), {
        statusCode: 400,
        isRetryable: false,
        responseBody: '{"error":{"code":"json_validate_failed","failed_generation":"{\\"severity\\":\\"long_wait\\"}"}}',
      });
    let calls = 0;
    const result = await trackLlm({ usage: "rice", model: "m-invalid-once" }, async () => {
      calls++;
      if (calls === 1) throw invalid();
      return { usage };
    });
    expect(result.usage.inputTokens).toBe(10);
    let always = 0;
    await expect(trackLlm({ usage: "rice", model: "m-invalid-twice" }, async () => { always++; throw invalid(); })).rejects.toThrow(/schema/);
    expect(always).toBe(2);
  });

  it("survives a budget saved by an older version (hot reload keeps globalThis)", () => {
    const store = (globalThis as unknown as { __llmBudgets?: Map<string, unknown> }).__llmBudgets ?? new Map();
    (globalThis as unknown as { __llmBudgets: Map<string, unknown> }).__llmBudgets = store;
    store.set("m-old", { notBefore: 0, lastTokens: 3000 });
    expect(waitBeforeCall("m-old", 1_000, "rice")).toBe(0);
    noteRateLimit("m-old", { "x-ratelimit-remaining-tokens": "100", "x-ratelimit-reset-tokens": "5s" }, 3000, 1_000, "rice");
    expect(waitBeforeCall("m-old", 1_000, "rice")).toBe(5000);
  });

  it("paces each kind of call by its own size: a small call goes, a big one waits for the window", () => {
    const now = 2_000_000;
    noteRateLimit("m-kinds", { "x-ratelimit-remaining-tokens": "7000", "x-ratelimit-reset-tokens": "50s" }, 5000, now, "grouping");
    noteRateLimit("m-kinds", { "x-ratelimit-remaining-tokens": "3562", "x-ratelimit-reset-tokens": "33.284s" }, 1500, now, "rice");
    expect(waitBeforeCall("m-kinds", now, "rice")).toBe(0);
    expect(waitBeforeCall("m-kinds", now, "grouping")).toBe(33284);
    // Once the window has reset, it goes.
    expect(waitBeforeCall("m-kinds", now + 34_000, "grouping")).toBe(0);
  });

  it("paces the next call when the window is nearly spent", () => {
    const now = 1_000_000;
    noteRateLimit("m-pace", { "x-ratelimit-remaining-tokens": "56", "x-ratelimit-reset-tokens": "59.58s" }, 5000, now);
    expect(waitBeforeCall("m-pace", now)).toBe(59580);
    noteRateLimit("m-free", { "x-ratelimit-remaining-tokens": "7000", "x-ratelimit-reset-tokens": "10s" }, 1000, now);
    expect(waitBeforeCall("m-free", now)).toBe(0);
  });

  it("trackLlm waits after a 429, retries, and records both attempts", async () => {
    let calls = 0;
    const result = await trackLlm({ usage: "grouping", model: "m-retry" }, async () => {
      calls++;
      if (calls === 1) throw rateLimit("0.01");
      return { usage };
    });
    expect(result.usage.inputTokens).toBe(10);
    expect(calls).toBe(2);
    const rows = memoryLlmCalls().filter((c) => c.model === "m-retry");
    expect(rows.map((r) => [r.success, r.metadata.attempt ?? 1])).toEqual([
      [false, 1],
      [true, 2],
    ]);
  });

  it("gives up after the allowed retries, and doesn't retry a bad request", async () => {
    let calls = 0;
    await expect(trackLlm({ usage: "rice", model: "m-give-up" }, async () => { calls++; throw rateLimit("0.01"); })).rejects.toThrow(/Rate limit/);
    expect(calls).toBe(3);
    let bad = 0;
    await expect(trackLlm({ usage: "rice", model: "m-bad" }, async () => { bad++; throw Object.assign(new Error("Failed to validate JSON"), { statusCode: 400, isRetryable: false }); })).rejects.toThrow();
    expect(bad).toBe(1);
  });
});

describe("OpenAI credit spent", () => {
  it("is not a rate limit: no wait, no retry", async () => {
    const { rateLimitWaitMs, isTransient, isQuotaExhausted } = await import("@/lib/llm-rate-limit");
    const error = { statusCode: 429, isRetryable: true, responseBody: '{"error":{"code":"insufficient_quota","message":"You exceeded your current quota"}}', responseHeaders: {} };
    expect(isQuotaExhausted(error)).toBe(true);
    expect(rateLimitWaitMs(error)).toBeNull();
    expect(isTransient(error)).toBe(false);
    expect(rateLimitWaitMs({ statusCode: 429, responseHeaders: { "retry-after": "2" } })).toBe(2000);
  });
});
