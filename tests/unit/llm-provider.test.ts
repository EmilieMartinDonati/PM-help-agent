import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { analysisModelsLabel, resolveAlignmentModel, resolveEffortModel, resolveAnalysisModels, resolveModel, resolveStoryModel, resolveTriageModel } from "@/lib/llm";

/* Each step (triage, grouping, rice, story, default) picks its provider and its model. */

const VARS = [
  "GROQ_API_KEY", "OPENAI_API_KEY", "MISTRAL_API_KEY", "LLM_PROVIDER", "TRIAGE_PROVIDER", "GROUPING_PROVIDER", "RICE_PROVIDER", "STORY_PROVIDER",
  "GROQ_MODEL", "OPENAI_MODEL", "GROQ_TRIAGE_MODEL", "OPENAI_GROUPING_MODEL", "OPENAI_RICE_MODEL", "OPENAI_STORY_MODEL", "ALIGNMENT_PROVIDER", "OPENAI_ALIGNMENT_MODEL", "EFFORT_PROVIDER", "OPENAI_EFFORT_MODEL", "ALIGNMENT_MODEL", "GROUPING_MODEL", "RICE_MODEL", "STORY_MODEL",
];

describe("which LLM for each step", () => {
  beforeEach(() => {
    for (const name of VARS) vi.stubEnv(name, "");
    vi.stubEnv("GROQ_API_KEY", "g");
    vi.stubEnv("OPENAI_API_KEY", "o");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("nothing chosen: Groq first, with its defaults (as before)", () => {
    expect(resolveModel()?.label).toBe("groq/openai/gpt-oss-20b");
    expect(resolveTriageModel()?.label).toBe("groq/openai/gpt-oss-20b");
    expect(resolveStoryModel()?.label).toBe("groq/openai/gpt-oss-120b");
  });

  it("LLM_PROVIDER moves every step; <PROVIDER>_MODEL sets the model", () => {
    vi.stubEnv("LLM_PROVIDER", "openai");
    expect(resolveTriageModel()?.label).toBe("openai/gpt-6.1-terra");
    expect(analysisModelsLabel(resolveAnalysisModels())).toBe("openai/gpt-6.1-terra");
    vi.stubEnv("OPENAI_MODEL", "gpt-6-luna");
    expect(resolveStoryModel()?.label).toBe("openai/gpt-6-luna");
  });

  it("one provider per step, one model per provider and step", () => {
    vi.stubEnv("TRIAGE_PROVIDER", "groq");
    vi.stubEnv("GROQ_TRIAGE_MODEL", "llama-3.1-8b-instant");
    vi.stubEnv("GROUPING_PROVIDER", "openai");
    vi.stubEnv("OPENAI_GROUPING_MODEL", "gpt-6.1-terra");
    vi.stubEnv("RICE_PROVIDER", "openai");
    vi.stubEnv("OPENAI_RICE_MODEL", "gpt-6-luna");
    expect(resolveTriageModel()?.label).toBe("groq/llama-3.1-8b-instant");
    expect(resolveTriageModel()?.schemaInPrompt).toBe(true);
    const models = resolveAnalysisModels()!;
    expect([models.grouping.label, models.rice.label]).toEqual(["openai/gpt-6.1-terra", "openai/gpt-6-luna"]);
    // The others stay on the default provider.
    expect(resolveStoryModel()?.label).toBe("groq/openai/gpt-oss-120b");
  });

  it("the effort has its own step, named in the analysis label", () => {
    vi.stubEnv("EFFORT_PROVIDER", "openai");
    vi.stubEnv("OPENAI_EFFORT_MODEL", "gpt-6-luna");
    expect(resolveEffortModel()?.label).toBe("openai/gpt-6-luna");
    const models = resolveAnalysisModels()!;
    expect(models.effort.label).toBe("openai/gpt-6-luna");
    expect(analysisModelsLabel(models)).toBe(`regroupement ${models.grouping.label} · RICE ${models.rice.label} · effort openai/gpt-6-luna`);
  });

  it("the strategic alignment has its own step", () => {
    vi.stubEnv("ALIGNMENT_PROVIDER", "openai");
    vi.stubEnv("OPENAI_ALIGNMENT_MODEL", "gpt-6-luna");
    expect(resolveAlignmentModel()?.label).toBe("openai/gpt-6-luna");
    expect(resolveModel()?.label).toBe("groq/openai/gpt-oss-20b");
    // ALIGNMENT_MODEL is not an old Groq name: ignored.
    vi.stubEnv("ALIGNMENT_PROVIDER", "groq");
    vi.stubEnv("ALIGNMENT_MODEL", "llama-3.1-8b-instant");
    expect(resolveAlignmentModel()?.label).toBe("groq/openai/gpt-oss-20b");
  });

  it("the old Groq names still work, only on Groq", () => {
    vi.stubEnv("GROUPING_MODEL", "openai/gpt-oss-120b");
    expect(resolveAnalysisModels()?.grouping.label).toBe("groq/openai/gpt-oss-120b");
    vi.stubEnv("GROUPING_PROVIDER", "openai");
    expect(resolveAnalysisModels()?.grouping.label).toBe("openai/gpt-6.1-terra");
  });

  it("a provider without its key is skipped", () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubEnv("TRIAGE_PROVIDER", "openai");
    expect(resolveTriageModel()?.label).toBe("groq/openai/gpt-oss-20b");
    vi.stubEnv("GROQ_API_KEY", "");
    expect(resolveTriageModel()).toBeNull();
  });
});
