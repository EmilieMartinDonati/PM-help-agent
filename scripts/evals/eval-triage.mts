/**
 * Measures the triage on the annotated demo data (71 feedbacks with their
 * expected answer), with the LLM if a key is set, otherwise with the rules.
 * Uses the default rules (the Agent tab's rules live in the database: use the
 * "Tester" button there to measure them).
 *
 *   npm run eval:triage              # LLM (GROQ_API_KEY / MISTRAL_API_KEY), else rules
 *   npm run eval:triage -- --rules   # force the rule-based triage
 */
import { buildRuleSet, defaultTriageSettings } from "../../app/agent/_lib/rules";
import { evaluateTriage } from "../../app/quality/_lib/triage/triage-eval";
import { mockModules } from "../../app/configuration/_lib/mock-modules";
import { criticalThreshold } from "../../app/issues/_lib/triage-rules";
import { resolveTriageModel } from "../../lib/llm";
import { withLlmScope } from "../../lib/llm-usage";
import { loadGolden } from "./load-golden.mjs";

const resolved = process.argv.includes("--rules") ? null : resolveTriageModel();
const ruleSet = buildRuleSet("triage", defaultTriageSettings(criticalThreshold()), []);
const golden = await loadGolden();
console.log(`Jeu de référence : ${golden.from} · ${golden.dataset.feedbacks.length} feedbacks`);
const r = await withLlmScope("eval_triage", () => evaluateTriage(mockModules, ruleSet, resolved, golden.dataset));

const pct = (n: number, d: number) => `${n}/${d} (${Math.round((n / d) * 100)} %)`;
console.log(`Tri : ${r.mode} · seuil de criticité ${ruleSet.settings!.criticalThreshold} · ${r.total} feedbacks · ${r.durationMs} ms`);
console.log(`  Bug oui/non        ${pct(r.bug, r.total)}`);
console.log(`  Demande oui/non    ${pct(r.request, r.total)}`);
console.log(`  Critique oui/non   ${pct(r.critical, r.total)}`);
console.log(`  Bon module (bugs)  ${pct(r.module, r.bugs)}`);
console.log(`  Question d'usage   ${pct(r.usage, r.total)}`);
console.log(`  Avis oui/non       ${pct(r.opinion, r.total)}`);
console.log(`  Churn trouvés      ${r.churnFound}/${r.churnExpected} · ${r.churnFalse} signalé(s) à tort`);
if (resolved) console.log(`  Tokens             ${r.inputTokens} en entrée + ${r.outputTokens} en sortie`);
if (r.mistakes.length) console.log(`\nErreurs :\n  ${r.mistakes.join("\n  ")}`);
