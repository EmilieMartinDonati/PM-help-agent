/**
 * Measures the grouping alone on the feature requests of the reference set
 * (Qualité → Regroupement → Jeu de références): only the grouping call, its
 * own model (GROUPING_PROVIDER / <PROVIDER>_GROUPING_MODEL). The triage is
 * taken as perfect. Printed, not recorded.
 *
 *   npm run eval:grouping                 3 runs with the model (.env.local)
 *   npm run eval:grouping -- --runs 5
 *   npm run eval:grouping -- --rules      keyword grouping, no LLM
 */
import { evaluateGrouping } from "../../app/quality/_lib/grouping/grouping-eval";
import { resolveGroupingModel } from "../../lib/llm";
import { withLlmScope } from "../../lib/llm-usage";
import { pad, pct, runsArg } from "./args.mjs";
import { loadAnalysisRuleSet, loadModules } from "./load-context.mjs";
import { loadGolden } from "./load-golden.mjs";

const runs = runsArg();
const resolved = process.argv.includes("--rules") ? null : resolveGroupingModel();
const [golden, catalog, ruleSet] = await Promise.all([loadGolden(), loadModules(), loadAnalysisRuleSet()]);
console.log(`Jeu de référence : ${golden.from} · ${golden.dataset.needs.length} besoins · ${catalog.from}`);
console.log(`Regroupement : ${resolved?.label ?? "règles (sans LLM)"} · ${runs} essai${runs > 1 ? "s" : ""}`);

const r = await withLlmScope("eval_grouping", () =>
  evaluateGrouping(catalog.modules, ruleSet, resolved, runs, golden.dataset, (run) => console.log(`Essai ${run}/${runs}…`)),
);
const spread = (k: keyof (typeof r.perRun)[number], f = pct) => (r.runs > 1 ? `  (${r.perRun.map((p) => f(p[k])).join(" · ")})` : "");
const n = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

console.log(`\n${r.feedbacks} demandes, ${r.needs} besoins attendus · ${Math.round(r.durationMs / 1000)} s`);
console.log(`  Taux d'erreur         ${pct(r.mean.error)}${spread("error")}`);
console.log(`  Rattachements justes  ${pct(r.mean.precision)}${spread("precision")}`);
console.log(`  Demandes retrouvées   ${pct(r.mean.recall)}${spread("recall")}`);
console.log(`  Évolutions créées     ${n(r.mean.evolutions)} pour ${r.needs} besoins${spread("evolutions", n)}`);
console.log(`  Besoins coupés        ${n(r.mean.splitNeeds)}${spread("splitNeeds", n)}`);
console.log(`  Évolutions mélangées  ${n(r.mean.mixedEvolutions)}${spread("mixedEvolutions", n)}`);
console.log(`  Bon type              ${pct(r.mean.kind)}`);
console.log(`  Bonne fonctionnalité  ${pct(r.mean.feature)}`);
console.log(`  Demandes oubliées     ${n(r.mean.unassigned)}`);
if (r.runs > 1) console.log(`  Stabilité             ${pct(r.stability)} des besoins retrouvés à l'identique à chaque essai`);
if (resolved) console.log(`  Tokens                ${r.inputTokens} en entrée + ${r.outputTokens} en sortie`);

console.log("\nPar besoin (demandes retrouvées / attendues, par essai) :");
for (const row of r.rows) {
  const ok = row.foundPerRun.every((f) => f === row.expected) && row.evolutions.length === 1;
  console.log(`  ${ok ? "✓" : "✗"} ${pad(row.label, 50)} ${row.foundPerRun.map((f) => `${f}/${row.expected}`).join("  ")}${row.evolutions.length > 1 ? `  · coupé en ${row.evolutions.length}` : ""}`);
}
if (r.mistakes.length) console.log(`\nErreurs du premier essai :\n  ${r.mistakes.join("\n  ")}`);
