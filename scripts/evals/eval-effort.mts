/**
 * Measures the effort call alone, on the reference groups (each need with
 * exactly its annotated requests), against the expected size of each need
 * (Qualité → Effort → Jeu de références). Its own model (EFFORT_PROVIDER /
 * <PROVIDER>_EFFORT_MODEL). Printed, not recorded.
 *
 *   npm run eval:effort                 3 runs (.env.local)
 *   npm run eval:effort -- --runs 5
 */
import { evaluateEffort } from "../../app/quality/_lib/effort/effort-eval";
import { resolveEffortModel } from "../../lib/llm";
import { withLlmScope } from "../../lib/llm-usage";
import { pad, pct, runsArg } from "./args.mjs";
import { loadAnalysisRuleSet, loadModules } from "./load-context.mjs";
import { loadGolden } from "./load-golden.mjs";

const resolved = resolveEffortModel();
if (!resolved) {
  console.error("Aucune clé LLM (.env.local) : cette évaluation mesure un modèle.");
  process.exit(1);
}
const runs = runsArg();
const [golden, catalog, ruleSet] = await Promise.all([loadGolden(), loadModules(), loadAnalysisRuleSet()]);
console.log(`Jeu de référence : ${golden.from} · ${golden.dataset.needs.length} besoins · ${catalog.from}`);
console.log(`Effort : ${resolved.label} · ${runs} essai${runs > 1 ? "s" : ""}`);

const r = await withLlmScope("eval_effort", () =>
  evaluateEffort(catalog.modules, ruleSet, resolved, runs, golden.dataset, (run) => console.log(`Essai ${run}/${runs}…`)),
);

console.log(`\n${r.needs} besoins · ${Math.round(r.durationMs / 1000)} s`);
console.log(`  Taille juste       ${pct(r.exact)}`);
console.log(`  À une taille près  ${pct(r.withinOne)}`);
console.log(`  Écart moyen        ${r.meanSteps.toFixed(2)} taille`);
console.log(`  Tendance           ${r.bias > 0.15 ? "surestime" : r.bias < -0.15 ? "sous-estime" : "ni l'un ni l'autre"} (${r.bias >= 0 ? "+" : ""}${r.bias.toFixed(2)} taille en moyenne · ${r.over} au-dessus, ${r.under} en dessous)`);
if (r.runs > 1) console.log(`  Stabilité          ${pct(r.stability)}`);
if (r.missing) console.log(`  Oubliés            ${r.missing} (M par défaut)`);
console.log(`  Tokens             ${r.inputTokens} en entrée + ${r.outputTokens} en sortie`);

console.log("\nPar besoin (référence → essais) :");
for (const row of r.rows) {
  const ok = row.sizes.every((s) => s === row.expected);
  console.log(`  ${ok ? "✓" : "✗"} ${pad(row.label, 50)} ${row.expected} → ${row.sizes.map((s) => s ?? "—").join(", ")}`);
  if (!ok && row.reasoning) console.log(`      ${row.reasoning}`);
}
