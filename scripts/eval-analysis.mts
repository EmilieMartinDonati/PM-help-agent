/**
 * Measures the grouping of feature requests into evolutions on the annotated
 * demo data, with the LLM if a key is set, otherwise with the rules. The
 * triage is taken as perfect: this measures the analysis alone. Uses no team
 * instructions (they live in the database: use the "Tester" button of
 * Agent → Analyse to measure them).
 *
 *   npm run eval:analysis              # LLM (GROQ_API_KEY / MISTRAL_API_KEY), else rules
 *   npm run eval:analysis -- --rules   # force the rule-based analysis
 *   npm run eval:analysis -- --runs 3  # repeat, to see how stable the model is
 */
import { evaluateAnalysis } from "../app/agent/_lib/analysis-eval";
import { buildRuleSet } from "../app/agent/_lib/rules";
import { mockModules } from "../app/configuration/_lib/mock-modules";
import { resolveModel } from "../lib/llm";
import { withLlmScope } from "../lib/llm-usage";

const resolved = process.argv.includes("--rules") ? null : resolveModel();
const runsArg = process.argv.indexOf("--runs");
const runs = runsArg > 0 ? Math.max(1, Math.min(5, Number(process.argv[runsArg + 1]) || 1)) : 1;
const ruleSet = buildRuleSet("analysis", null, []);
const pct = (n: number, d: number) => `${n}/${d} (${d ? Math.round((n / d) * 100) : 0} %)`;

for (let run = 1; run <= runs; run++) {
  const r = await withLlmScope("eval_analysis", () => evaluateAnalysis(mockModules, ruleSet, resolved));
  console.log(`\nAnalyse${runs > 1 ? ` · essai ${run}/${runs}` : ""} : ${r.mode} · ${r.feedbacks} feedbacks avec une demande · ${Math.round(r.durationMs / 100) / 10} s`);
  console.log(`  Demandes retrouvées       ${pct(r.foundPairs, r.expectedPairs)}`);
  console.log(`  Rattachements justes      ${pct(r.correctLinks, r.links)}`);
  console.log(`  Évolutions                ${r.evolutions} pour ${r.topics} besoins attendus · ${r.splitTopics} besoin(s) coupé(s) · ${r.mixedEvolutions} évolution(s) mélangée(s)`);
  console.log(`  Bon type                  ${pct(r.correctKind, r.evolutions)}`);
  console.log(`  Bonne fonctionnalité      ${pct(r.correctFeature, r.featureExpected)}`);
  if (r.unassigned) console.log(`  Rattachés à rien          ${r.unassigned}`);
  if (resolved) console.log(`  Tokens                    ${r.inputTokens} en entrée + ${r.outputTokens} en sortie`);
  console.log("\n  Besoin                                              Demandes  Évolutions");
  for (const row of r.rows) console.log(`  ${row.label.padEnd(52)}${`${row.found}/${row.expected}`.padEnd(10)}${row.evolutions.length ? row.evolutions.join(" | ") : "—"}`);
  if (r.mistakes.length) console.log(`\n  Erreurs :\n    ${r.mistakes.join("\n    ")}`);
}
