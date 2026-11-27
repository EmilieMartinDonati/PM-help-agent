import { beforeEach, describe, expect, it } from "vitest";
import { aggregate } from "@/app/costs/_lib/aggregate";
import { costOf } from "@/lib/llm-pricing";
import { memoryLlmCalls, trackLlm, withLlmScope } from "@/lib/llm-usage";

const usage = (input: number, output: number, cached = 0) => ({
  inputTokens: input,
  outputTokens: output,
  totalTokens: input + output,
  inputTokenDetails: { noCacheTokens: input - cached, cacheReadTokens: cached, cacheWriteTokens: 0 },
  outputTokenDetails: { textTokens: output, reasoningTokens: 0 },
});

describe("LLM usage tracking", () => {
  beforeEach(() => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    memoryLlmCalls().length = 0;
  });

  it("records a successful call with its tokens and duration", async () => {
    const result = await trackLlm({ usage: "triage", model: "groq/openai/gpt-oss-20b", metadata: { items: 20 } }, async () => ({ output: "ok", usage: usage(1000, 200, 400) as never }));
    expect(result.output).toBe("ok");
    const [call] = memoryLlmCalls();
    expect(call).toMatchObject({ usage: "triage", model: "groq/openai/gpt-oss-20b", inputTokens: 1000, cachedInputTokens: 400, outputTokens: 200, success: true, error: null, metadata: { items: 20 } });
    expect(call!.durationMs).toBeGreaterThanOrEqual(0);
    expect(call!.finishedAt >= call!.startedAt).toBe(true);
  });

  it("records a failure and rethrows it", async () => {
    await expect(trackLlm({ usage: "user_stories", model: "groq/openai/gpt-oss-120b" }, async () => Promise.reject(new Error("rate limit")))).rejects.toThrow("rate limit");
    expect(memoryLlmCalls()[0]).toMatchObject({ usage: "user_stories", success: false, error: "Error: rate limit", inputTokens: 0 });
  });

  it("an evaluation scope re-labels the calls made inside it", async () => {
    await withLlmScope("eval_triage", () => trackLlm({ usage: "triage", model: "m" }, async () => ({ usage: usage(1, 1) as never })));
    expect(memoryLlmCalls()[0]).toMatchObject({ usage: "eval_triage", metadata: { calledAs: "triage" } });
  });
});

describe("costs", () => {
  it("prices input, cached input and output per million tokens", () => {
    // gpt-oss-20b: 0.075 in, 0.0375 cached, 0.30 out.
    expect(costOf("groq/openai/gpt-oss-20b", { inputTokens: 1_000_000, cachedInputTokens: 0, outputTokens: 1_000_000 })).toBeCloseTo(0.375);
    expect(costOf("groq/openai/gpt-oss-20b", { inputTokens: 1_000_000, cachedInputTokens: 1_000_000, outputTokens: 0 })).toBeCloseTo(0.0375);
    expect(costOf("mistral/inconnu", { inputTokens: 10, cachedInputTokens: 0, outputTokens: 10 })).toBeNull();
  });

  it("aggregates per usage with unit costs from items", () => {
    const now = Date.parse("2026-11-27T12:00:00Z");
    const call = (usage: "triage" | "user_stories", items: number, success = true) => ({
      usage, model: "groq/openai/gpt-oss-20b", startedAt: new Date(now - 1000).toISOString(), finishedAt: new Date(now).toISOString(), durationMs: 1000,
      inputTokens: 1_000_000, cachedInputTokens: 0, outputTokens: 0, success, error: null, metadata: { items },
    });
    const { total, byUsage } = aggregate([call("triage", 20), call("triage", 20), call("user_stories", 1, false)], 7, now);
    expect(total.calls).toBe(3);
    expect(total.failures).toBe(1);
    const triage = byUsage.find((u) => u.usage === "triage")!;
    expect(triage.cost).toBeCloseTo(0.15);
    expect(triage.items).toBe(40);
    expect(triage.cost / triage.items).toBeCloseTo(0.00375);
  });
});
