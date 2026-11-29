/**
 * Evaluates the current version of the analysis (grouping + RICE) against the
 * reference dataset, and records it: it shows in Qualité → Regroupement / RICE → Évaluations.
 *
 *   npm run eval                    3 runs with the model (.env.local)
 *   npm run eval -- --runs 5
 *   npm run eval -- --rules         without an LLM (keyword grouping)
 *   npm run eval -- --replay        the latest evaluation's answers, run again
 *                                   through the current computation (no LLM)
 *   npm run eval -- --replay <id>   same, for a given evaluation
 */
import { fingerprintOf, versionKeyOf } from "../../app/quality/_lib/analysis/version-eval";
import { startEvaluation, startReplay } from "../../app/quality/_lib/analysis/version-eval-run";
import { listAnalysisEvals } from "../../app/quality/_lib/analysis/version-eval-store";
import { describeChanges, METRIC_LABELS, METRICS, type AnalysisEvalRun } from "../../app/quality/_lib/analysis/version-eval-shared";
import { resolveAnalysisModels } from "../../lib/llm";
import { loadGolden } from "./load-golden.mjs";
import { loadAnalysisRuleSet, loadModules } from "./load-context.mjs";

const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i < 0 ? null : (process.argv[i + 1] ?? "");
};
const runs = Math.max(1, Math.min(5, Number(arg("--runs")) || 3));
const replay = process.argv.includes("--replay") ? arg("--replay") || "latest" : null;
const models = process.argv.includes("--rules") ? null : resolveAnalysisModels();

const [golden, catalog, ruleSet] = await Promise.all([loadGolden(), loadModules(), loadAnalysisRuleSet()]);
const context = { modules: catalog.modules, ruleSet, dataset: golden.dataset, onRun: (run: number, of: number) => console.log(`Essai ${run}/${of}…`) };
console.log(`Jeu de référence : ${golden.from} · ${golden.dataset.needs.length} besoins · ${catalog.from}`);

const before = await listAnalysisEvals();
let started;
if (replay) {
  const source = replay === "latest" ? [...before].reverse().find((e) => e.status === "succeeded" && e.mode !== "replay") : before.find((e) => e.id === replay);
  if (!source) {
    console.error("Aucune évaluation à rejouer.");
    process.exit(1);
  }
  console.log(`Rejeu des réponses de V${source.versionNumber} avec le calcul actuel (sans LLM)`);
  started = await startReplay({ ...context, evalId: source.id });
} else {
  const fingerprint = fingerprintOf(models, ruleSet, golden.dataset, catalog.modules);
  const known = before.find((e) => e.versionKey === versionKeyOf(fingerprint));
  const last = [...before].reverse().find((e) => e.status === "succeeded");
  console.log(known ? `Version déjà connue : V${known.versionNumber}` : `Nouvelle version : ${describeChanges(last?.fingerprint ?? null, fingerprint).join(" · ")}`);
  started = await startEvaluation({ ...context, models, runs });
}
await started.done;

const after = await listAnalysisEvals();
const done: AnalysisEvalRun | undefined = after.find((e) => e.id === started.id);
if (!done || done.status !== "succeeded" || !done.result) {
  console.error(`\nÉchec : ${done?.error ?? "inconnu"}`);
  process.exit(1);
}
const previous = [...after].filter((e) => e.status === "succeeded" && e.versionNumber < done.versionNumber).pop();
const pct = (n: number) => `${Math.round(n * 100)} %`.padStart(5);
console.log(`\nV${done.versionNumber} · ${done.runs} essai(s) · ${Math.round((done.durationMs ?? 0) / 1000)} s · ${done.inputTokens + done.outputTokens} tokens`);
console.log(`Taux d'erreur (plus bas = mieux)        moyenne  min–max${previous ? `   V${previous.versionNumber}` : ""}`);
for (const m of METRICS) {
  const s = done.result.summary[m];
  const was = previous?.result?.summary[m].mean;
  console.log(`  ${METRIC_LABELS[m].padEnd(36)}${pct(s.mean)}  ${pct(s.min)}–${pct(s.max).trim()}${was === undefined ? "" : `   ${pct(was)}`}`);
}
console.log("\nRésultat enregistré : Qualité → Regroupement / RICE → Évaluations.");
