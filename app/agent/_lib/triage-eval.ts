import type { Module } from "@/app/configuration/_lib/types";
import { heuristicTriage } from "@/app/issues/_lib/heuristic-triage";
import { defaultGoldenDataset, type GoldenBug, type GoldenDataset } from "./golden";
import { TRIAGE_BATCH_SIZE, triageWithLlm } from "@/app/issues/_lib/triage-llm";
import { decideTriage } from "@/app/issues/_lib/triage-rules";
import type { TriageResult } from "@/app/issues/_lib/triage-schema";
import type { ResolvedModel } from "@/lib/llm";
import { instructionsBlock, matchingKeywords } from "./rules";
import type { RuleSet } from "./types";

/*
 * Measures the triage on the annotated feedbacks of the golden dataset, with the rules in
 * force. Used by the "Tester" button of the Agent tab and by
 * `npm run eval:triage`. Not server-only so the script can import it.
 */

export interface TriageEvalResult {
  mode: string;
  rulesVersion: string;
  total: number;
  bug: number;
  request: number;
  critical: number;
  module: number;
  bugs: number;
  missing: number;
  mistakes: string[];
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
}

interface Item {
  id: string;
  source: string;
  subject: string | null;
  body: string;
  expected: { bug: GoldenBug | null; requests: string[] };
}

const itemsOf = (dataset: GoldenDataset): Item[] =>
  dataset.feedbacks.map((f) => ({ id: f.id, source: f.source, subject: f.subject, body: f.body, expected: { bug: f.bug, requests: f.requests } }));

/** What "critical" should be for this message, under the rules in force. */
function expectedCritical(item: Item, expected: Item["expected"], modules: Module[], ruleSet: RuleSet): boolean {
  if (!expected.bug) return false;
  const settings = ruleSet.settings!;
  if (expected.bug.blocking || matchingKeywords(`${item.subject}\n${item.body}`, settings.blockingKeywords).length > 0) return true;
  const target = modules.find((m) => m.name === expected.bug!.module);
  if (!target) return false;
  if (settings.alwaysCriticalModuleIds.includes(target.id)) return true;
  const feature = target.features.find((f) => f.name === expected.bug!.feature);
  return (feature?.criticity ?? target.criticity) >= settings.criticalThreshold;
}

export async function evaluateTriage(modules: Module[], ruleSet: RuleSet, resolved: ResolvedModel | null, dataset: GoldenDataset = defaultGoldenDataset()): Promise<TriageEvalResult> {
  const started = Date.now();
  const ITEMS = itemsOf(dataset);
  const settings = ruleSet.settings!;
  const results = new Map<string, TriageResult>();
  let inputTokens = 0;
  let outputTokens = 0;

  if (resolved) {
    const instructions = instructionsBlock(ruleSet.instructions);
    for (let i = 0; i < ITEMS.length; i += TRIAGE_BATCH_SIZE) {
      const answer = await triageWithLlm(ITEMS.slice(i, i + TRIAGE_BATCH_SIZE), modules, resolved, instructions);
      answer.results.forEach((r) => results.set(r.feedbackId, r));
      inputTokens += answer.usage.inputTokens;
      outputTokens += answer.usage.outputTokens;
    }
  } else {
    ITEMS.forEach((item) => results.set(item.id, heuristicTriage(item, modules)));
  }

  const score = { bug: 0, request: 0, critical: 0, module: 0, missing: 0 };
  const mistakes: string[] = [];
  for (const item of ITEMS) {
    const result = results.get(item.id);
    if (!result) {
      score.missing++;
      mistakes.push(`${item.id} : pas de réponse du modèle`);
      continue;
    }
    const decision = decideTriage(result, modules, {
      threshold: settings.criticalThreshold,
      alwaysCriticalModuleIds: settings.alwaysCriticalModuleIds,
      blockingKeywords: settings.blockingKeywords,
      text: `${item.subject}\n${item.body}`,
    });
    const isBug = Boolean(item.expected.bug);
    const isRequest = item.expected.requests.length > 0;
    const critical = expectedCritical(item, item.expected, modules, ruleSet);
    const moduleName = modules.find((m) => m.id === decision.moduleId)?.name ?? "aucun";

    if (decision.isBug === isBug) score.bug++;
    else mistakes.push(`${item.id} : bug attendu ${isBug ? "oui" : "non"}, obtenu ${decision.isBug ? "oui" : "non"}`);
    if (decision.isFeatureRequest === isRequest) score.request++;
    else mistakes.push(`${item.id} : demande attendue ${isRequest ? "oui" : "non"}, obtenue ${decision.isFeatureRequest ? "oui" : "non"}`);
    if (decision.isCritical === critical) score.critical++;
    else mistakes.push(`${item.id} : critique attendu ${critical ? "oui" : "non"}, obtenu ${decision.isCritical ? "oui" : "non"}`);
    if (item.expected.bug && decision.isBug) {
      if (moduleName === item.expected.bug.module) score.module++;
      else mistakes.push(`${item.id} : module attendu ${item.expected.bug.module}, obtenu ${moduleName}`);
    }
  }

  return {
    mode: resolved?.label ?? "règles (sans LLM)",
    rulesVersion: ruleSet.version,
    total: ITEMS.length,
    bug: score.bug,
    request: score.request,
    critical: score.critical,
    module: score.module,
    bugs: ITEMS.filter((i) => i.expected.bug).length,
    missing: score.missing,
    mistakes,
    inputTokens,
    outputTokens,
    durationMs: Date.now() - started,
  };
}
