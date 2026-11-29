import { connection } from "next/server";
import { Suspense } from "react";
import { DevOnly } from "@/app/components/dev-mode";
import { getModules } from "@/app/configuration/_lib/repository";
import { getStrategy } from "@/app/configuration/_lib/strategy-store";
import { analysisSystemPrompt } from "@/app/evolutions/_lib/analysis-llm";
import { alignmentSystemPrompt } from "@/app/evolutions/_lib/alignment-llm";
import { enrichEvolutions } from "@/app/evolutions/_lib/enrich";
import { evolutionInput, priorityScore } from "@/app/evolutions/_lib/formula";
import { listEvolutions } from "@/app/evolutions/_lib/store";
import { isLlmConfigured } from "@/lib/llm";
import AnalysisTest from "../_components/AnalysisTest";
import FormulaEditor from "../_components/FormulaEditor";
import PromptPreview from "../_components/PromptPreview";
import RulesEditor from "../_components/RulesEditor";
import Section from "../_components/Section";
import { instructionsBlock } from "../_lib/rules";
import { getFormula, getRuleSet, listRules } from "../_lib/store";

const EXAMPLES = [
  "Un export qu'on peut obtenir en passant par le CSV puis Excel a un impact faible : il existe un contournement.",
  "Les tâches sont le cœur du produit : une amélioration des tâches a un impact au moins fort.",
  "Sépare les demandes d'export par type de document (rapports, Gantt, temps passés).",
];

export default function AgentAnalysisPage() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-zinc-200 dark:bg-zinc-800" />}>
      <AnalysisRules />
    </Suspense>
  );
}

async function AnalysisRules() {
  await connection();
  const [rules, ruleSet, formula, evolutions, { modules }, strategy] = await Promise.all([listRules(), getRuleSet("analysis"), getFormula(), listEvolutions(), getModules(), getStrategy()]);
  // The preview runs on the real evolutions to review, the best ones first.
  const samples = enrichEvolutions(evolutions, modules, strategy.premiumDomains)
    .filter((e) => e.status === "to_review" && e.kind !== "already_exists")
    .sort((a, b) => priorityScore(b, formula) - priorityScore(a, formula))
    .slice(0, 6)
    .map((e) => ({ title: e.title, input: evolutionInput(e) }));

  return (
    <div className="flex flex-col gap-6">
      <Section
        title="Formule de priorisation"
        badge="appliquée par le code"
        description="Le RICE par défaut. Ajoutez la criticité des fonctionnalités (Configuration → Produit), le poids des clients premium, l'alignement avec la stratégie (Configuration → Stratégie) et le risque de churn repéré au tri. Le score est recalculé à chaque affichage : un changement s'applique à toutes les évolutions."
      >
        <FormulaEditor initial={formula} samples={samples} />
      </Section>

      <Section
        title="Consignes pour l'agent"
        badge="ajoutées au prompt"
        description="Comment regrouper les demandes et proposer le RICE : contournements possibles, cœur du produit, besoins à séparer. Elles s'appliquent aux prochaines analyses ; les valeurs RICE que vous avez modifiées ne sont jamais écrasées."
      >
        <RulesEditor scope="analysis" rules={rules.filter((r) => r.scope === "analysis")} examples={EXAMPLES} />
      </Section>

      <DevOnly>
      <Section title="Mesurer le regroupement" description="L'analyse est rejouée sur les demandes du jeu de référence (onglet Qualité), dont on connaît le bon regroupement. Le tri est supposé parfait : seul le regroupement est mesuré.">
        <AnalysisTest llmConfigured={isLlmConfigured()} />
      </Section>
      </DevOnly>

      <DevOnly>
      <PromptPreview
        title="Prompt d'alignement stratégique"
        prompt={alignmentSystemPrompt()}
        version={strategy.strategy ? "stratégie enregistrée" : "aucune stratégie"}
        extra="Après chaque analyse, et dès que la stratégie change : la stratégie, puis le titre et le résumé des évolutions à étudier ou acceptées pas encore évaluées sur ce texte (40 par appel)."
      />
      </DevOnly>

      <DevOnly>
      <PromptPreview
        prompt={analysisSystemPrompt(instructionsBlock(ruleSet.instructions))}
        version={ruleSet.version}
        extra="Deux appels par lot de 20 demandes. Regroupement : le catalogue, la liste des évolutions existantes et les demandes. RICE : les besoins trouvés, avec leurs extraits, le début de chaque message et jusqu'à 10 extraits des demandes précédentes. Chaque analyse garde la version des règles utilisée."
      />
      </DevOnly>
    </div>
  );
}
