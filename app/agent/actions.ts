"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getModules } from "@/app/configuration/_lib/repository";
import { resolveAnalysisModels, resolveTriageModel } from "@/lib/llm";
import { withLlmScope } from "@/lib/llm-usage";
import { MAX_RULE_LENGTH } from "./_lib/rules";
import { createRule, deleteRule, getRuleSet, RuleLimitError, saveFormula, saveStoryFormat, saveTriageSettings, updateRule } from "./_lib/store";
import { MAX_EXAMPLE_LENGTH, MAX_EXAMPLES, STORY_SECTIONS } from "@/app/user-stories/_lib/story-format";
import { evaluateAnalysis, type AnalysisEvalResult } from "@/app/quality/_lib/analysis/analysis-eval";
import { getGoldenDataset } from "@/app/quality/_lib/golden/golden-store";
import { evaluateTriage, type TriageEvalResult } from "@/app/quality/_lib/triage/triage-eval";

/*
 * TODO once sign-in exists: check the user (product owner or customer
 * service) in these Server Functions, and record who wrote each rule.
 */

type Result = { ok: true } | { ok: false; error: string };

function done(): Result {
  revalidatePath("/agent", "layout");
  return { ok: true };
}

function failed(error: unknown): Result {
  if (error instanceof RuleLimitError) return { ok: false, error: error.message };
  console.error("[agent rules]", error);
  return { ok: false, error: "L'enregistrement a échoué. Réessayez." };
}

const formulaInput = z.object({
  weights: z.record(z.string(), z.number().min(0).max(2)),
  premiumMultiplier: z.number().min(1).max(5),
  alignmentCoefficients: z.object({ aligned: z.number().min(0.1).max(3), neutral: z.number().min(0.1).max(3), off: z.number().min(0.1).max(3) }),
});

/** The priority formula: applied by the code to every evolution score. */
export async function saveFormulaAction(input: unknown): Promise<Result> {
  const parsed = formulaInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Formule invalide." };
  try {
    await saveFormula(parsed.data);
    revalidatePath("/evolutions");
    return done();
  } catch (error) {
    return failed(error);
  }
}

const storyFormatInput = z.object({
  sections: z.object(Object.fromEntries(STORY_SECTIONS.map((section) => [section, z.boolean()]))),
  examples: z.array(z.object({ title: z.string().max(120), body: z.string().max(MAX_EXAMPLE_LENGTH) })).max(MAX_EXAMPLES),
  review: z.boolean(),
});

/** The team's format of the user stories: sections, exemplary stories, proofreading. */
export async function saveStoryFormatAction(input: unknown): Promise<Result> {
  const parsed = storyFormatInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Format invalide (trois exemples au plus, 4 000 caractères chacun)." };
  try {
    await saveStoryFormat(parsed.data);
    return done();
  } catch (error) {
    return failed(error);
  }
}

const settingsInput = z.object({
  criticalThreshold: z.number().int().min(1).max(10),
  alwaysCriticalModuleIds: z.array(z.uuid()).max(50),
  blockingKeywords: z.array(z.string().max(60)).max(30),
});

export async function saveTriageSettingsAction(input: unknown): Promise<Result> {
  const parsed = settingsInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Réglages invalides." };
  try {
    await saveTriageSettings(parsed.data);
    return done();
  } catch (error) {
    return failed(error);
  }
}

const scope = z.enum(["triage", "analysis"]);
const author = z.enum(["product_owner", "customer_service"]);

export async function addRule(input: unknown): Promise<Result> {
  const parsed = z.object({ scope, author, text: z.string().trim().min(1).max(MAX_RULE_LENGTH) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: `La règle doit faire entre 1 et ${MAX_RULE_LENGTH} caractères.` };
  try {
    await createRule(parsed.data);
    return done();
  } catch (error) {
    return failed(error);
  }
}

export async function editRule(id: string, input: unknown): Promise<Result> {
  const parsed = z
    .object({ text: z.string().trim().min(1).max(MAX_RULE_LENGTH).optional(), author: author.optional(), enabled: z.boolean().optional() })
    .safeParse(input);
  if (!parsed.success || !z.uuid().safeParse(id).success) return { ok: false, error: "Modification invalide." };
  try {
    await updateRule(id, parsed.data);
    return done();
  } catch (error) {
    return failed(error);
  }
}

export async function removeRule(id: string): Promise<Result> {
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Règle invalide." };
  try {
    await deleteRule(id);
    return done();
  } catch (error) {
    return failed(error);
  }
}

/** Runs the triage on the annotated reference feedbacks with the rules in force. Costs LLM tokens. */
export async function testTriageRules(): Promise<{ ok: true; result: TriageEvalResult } | { ok: false; error: string }> {
  try {
    const [{ modules }, ruleSet, dataset] = await Promise.all([getModules(), getRuleSet("triage"), getGoldenDataset()]);
    return { ok: true, result: await withLlmScope("eval_triage", () => evaluateTriage(modules, ruleSet, resolveTriageModel(), dataset)) };
  } catch (error) {
    console.error("[agent rules] test failed", error);
    return { ok: false, error: "Le test a échoué (modèle indisponible ?). Réessayez." };
  }
}

/** Runs the grouping on the annotated demo requests with the instructions in force. Costs LLM tokens. */
export async function testAnalysisRules(): Promise<{ ok: true; result: AnalysisEvalResult } | { ok: false; error: string }> {
  try {
    const [{ modules }, ruleSet, dataset] = await Promise.all([getModules(), getRuleSet("analysis"), getGoldenDataset()]);
    return { ok: true, result: await withLlmScope("eval_analysis", () => evaluateAnalysis(modules, ruleSet, resolveAnalysisModels(), dataset)) };
  } catch (error) {
    console.error("[agent rules] analysis test failed", error);
    return { ok: false, error: "Le test a échoué (modèle indisponible ?). Réessayez." };
  }
}

