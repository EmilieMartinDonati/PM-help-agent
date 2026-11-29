/**
 * Measures the RICE call alone, on the reference groups (each need with
 * exactly its annotated requests, Qualité → RICE → Jeu de références): the
 * signals per request, then impact and confidence computed by the code,
 * against the expected values. Its own model (RICE_PROVIDER /
 * <PROVIDER>_RICE_MODEL). The effort has its own script. Printed, not recorded.
 *
 *   npm run eval:rice                 3 runs (.env.local)
 *   npm run eval:rice -- --runs 5
 */
import { SCALES } from "../../app/quality/_lib/analysis/rice-eval-shared";
import { evaluateRiceOnReference, RICE_REFERENCE_FIELDS } from "../../app/quality/_lib/rice/rice-reference-eval";
import { resolveRiceModel } from "../../lib/llm";
import { withLlmScope } from "../../lib/llm-usage";
import { pad, pct, runsArg } from "./args.mjs";
import { loadAnalysisRuleSet, loadModules } from "./load-context.mjs";
import { loadGolden } from "./load-golden.mjs";

const resolved = resolveRiceModel();
if (!resolved) {
  console.error("Aucune clé LLM (.env.local) : cette évaluation mesure un modèle.");
  process.exit(1);
}
const runs = runsArg();
const [golden, catalog, ruleSet] = await Promise.all([loadGolden(), loadModules(), loadAnalysisRuleSet()]);
console.log(`Jeu de référence : ${golden.from} · ${golden.dataset.needs.length} besoins · ${catalog.from}`);
console.log(`RICE : ${resolved.label} · ${runs} essai${runs > 1 ? "s" : ""}`);

const r = await withLlmScope("eval_rice", () =>
  evaluateRiceOnReference(catalog.modules, ruleSet, resolved, runs, golden.dataset, (run) => console.log(`Essai ${run}/${runs}…`)),
);
const LABELS = { impact: "Impact (calculé)", confidence: "Confiance", impactLlm: "Impact (avis du LLM)" } as const;
const SIGNALS = { blocking: "Blocage", frequency: "Fréquence", breadth: "Portée", clarity: "Clarté" } as const;

console.log(`\n${r.needs} besoins · règles de calcul v${r.rulesVersion} · ${Math.round(r.durationMs / 1000)} s`);
console.log(`  ${pad("", 22)} juste   à un cran   écart moyen   stabilité`);
for (const f of RICE_REFERENCE_FIELDS) {
  const s = r.fields[f];
  console.log(`  ${pad(LABELS[f], 22)} ${pad(pct(s.exact), 7)} ${pad(pct(s.withinOne), 11)} ${pad(`${s.meanSteps.toFixed(2)} cran`, 13)} ${pct(s.stability)}`);
}
console.log(`  Signaux justes : ${Object.entries(SIGNALS).map(([k, l]) => `${l} ${pct(r.signals[k as keyof typeof SIGNALS])}`).join(" · ")}`);
if (r.missing) console.log(`  Besoins oubliés par le modèle : ${r.missing} (valeurs neutres)`);
console.log(`  Tokens : ${r.inputTokens} en entrée + ${r.outputTokens} en sortie`);

const label = (field: "impact" | "confidence", v: number | null) => (v === null ? "—" : (SCALES[field].find((s) => s.value === v)?.label ?? String(v)));
console.log("\nPar besoin (référence → essais) :");
for (const t of r.topics) {
  const cell = (field: "impact" | "confidence") => {
    const values = t.values[field];
    const ok = values.every((v) => v === t.golden[field]);
    return `${ok ? "✓" : "✗"} ${pad(`${label(field, t.golden[field])} → ${values.map((v) => label(field, v)).join(", ")}`, 34)}`;
  };
  console.log(`  ${pad(t.label, 50)} Impact ${cell("impact")} Confiance ${cell("confidence")}`);
}
