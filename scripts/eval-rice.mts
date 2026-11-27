/**
 * Impact, confidence and effort against the golden dataset, over several runs
 * of the same analysis (variance of the model). With the LLM if a key is set,
 * otherwise with the rules. Saves the result so Agent → Qualité shows it when
 * Supabase is configured.
 *
 *   npm run eval:rice                 # 3 runs
 *   npm run eval:rice -- --runs 5
 *   npm run eval:rice -- --rules      # rule-based analysis (reference = itself)
 */
import { buildRuleSet } from "../app/agent/_lib/rules";
import { evaluateRice, RICE_FIELDS, SCALES, SIGNAL_FIELDS, stepOf } from "../app/agent/_lib/rice-eval";
import { mockModules } from "../app/configuration/_lib/mock-modules";
import { resolveModel } from "../lib/llm";
import { withLlmScope } from "../lib/llm-usage";
import { createClient } from "@supabase/supabase-js";
import type { Database, Json } from "../lib/supabase/database.types";

const resolved = process.argv.includes("--rules") ? null : resolveModel();
const runsArg = process.argv.indexOf("--runs");
const runs = runsArg > 0 ? Math.max(1, Math.min(10, Number(process.argv[runsArg + 1]) || 3)) : 3;
const pct = (n: number) => `${Math.round(n * 100)} %`.padStart(5);
const label = (field: (typeof RICE_FIELDS)[number], v: number | null) => (v === null ? "—" : (SCALES[field].find((s) => s.value === v)?.label ?? String(v)));

const r = await withLlmScope("eval_rice", () => evaluateRice(mockModules, buildRuleSet("analysis", null, []), resolved, runs, (run) => console.log(`Essai ${run}/${runs}…`)));

console.log(`\nRICE : ${r.model} · ${r.runs} essai(s) · ${Math.round(r.durationMs / 1000)} s${resolved ? ` · ${r.inputTokens}+${r.outputTokens} tokens` : ""}\n`);
console.log("              Juste  À 1 cran  Stable  Écart moyen");
for (const f of RICE_FIELDS) {
  const s = r.fields[f];
  console.log(`  ${f.padEnd(11)}${pct(s.exact)}    ${pct(s.withinOne)}   ${pct(s.stability)}   ${s.meanSteps.toFixed(2)} cran${s.missing ? `   (${s.missing} non trouvés)` : ""}`);
}
console.log(`\n  Signaux justes : ${SIGNAL_FIELDS.map((f) => `${f} ${pct(r.signals[f]).trim()}`).join(" · ")}\n`);
for (const t of r.topics) {
  const cells = RICE_FIELDS.map((f) => {
    const values = t.values[f].map((v) => label(f, v));
    const off = t.values[f].some((v) => v !== null && Math.abs(stepOf(f, v) - stepOf(f, t.golden[f])) > 1);
    return `${f} ${label(f, t.golden[f])} ← ${values.join(" ")}${off ? " ⚠" : ""}`;
  });
  console.log(`  ${t.label}\n    ${cells.join("\n    ")}`);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secretKey = process.env.SUPABASE_SECRET_KEY;
if (url && secretKey) {
  const supabase = createClient<Database>(url, secretKey, { auth: { persistSession: false } });
  const { error } = await supabase.from("eval_runs").insert({ kind: "rice", status: "succeeded", model: r.model, runs: r.runs, result: r as unknown as Json, finished_at: new Date().toISOString() });
  console.log(error ? `\nRésultat non enregistré : ${error.message}` : "\nRésultat enregistré : Agent → Qualité.");
}
