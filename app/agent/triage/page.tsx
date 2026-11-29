import { connection } from "next/server";
import { Suspense } from "react";
import { DevOnly } from "@/app/components/dev-mode";
import { getModules } from "@/app/configuration/_lib/repository";
import { triageSystemPrompt } from "@/app/issues/_lib/triage-llm";
import { isLlmConfigured } from "@/lib/llm";
import PromptPreview from "../_components/PromptPreview";
import RulesEditor from "../_components/RulesEditor";
import Section from "../_components/Section";
import TriageSettingsForm from "../_components/TriageSettingsForm";
import TriageTest from "../_components/TriageTest";
import { instructionsBlock } from "../_lib/rules";
import { getRuleSet, getTriageSettings, listRules } from "../_lib/store";

const EXAMPLES = [
  "Une erreur de montant ou de TVA sur une facture est toujours un bug, jamais une demande.",
  "« Impossible de se connecter » pour plusieurs personnes d'une même entreprise est bloquant.",
  "Une lenteur ressentie sans erreur n'est pas bloquante.",
];

export default function AgentTriagePage() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-zinc-200 dark:bg-zinc-800" />}>
      <TriageRules />
    </Suspense>
  );
}

async function TriageRules() {
  await connection();
  const [settings, rules, { modules }, ruleSet] = await Promise.all([getTriageSettings(), listRules(), getModules(), getRuleSet("triage")]);

  return (
    <div className="flex flex-col gap-6">
      <Section
        title="Règles appliquées par le code"
        badge="fiables, testées"
        description="Elles décident si un bug est critique, donc s'il part dans #dev. Le modèle ne peut pas les contourner."
      >
        <TriageSettingsForm initial={settings} modules={modules.map((m) => ({ id: m.id, name: m.name, criticity: m.criticity, features: m.features }))} />
      </Section>

      <Section
        title="Consignes pour l'agent"
        badge="ajoutées au prompt"
        description="Ce que l'agent doit savoir pour mieux trier : ce qui est un bug ou non, ce qui bloque vraiment les clients. Le modèle les suit le plus souvent, pas toujours : testez."
      >
        <RulesEditor scope="triage" rules={rules.filter((r) => r.scope === "triage")} examples={EXAMPLES} />
      </Section>

      <DevOnly>
      <Section title="Mesurer l'effet des règles" description="Le tri est rejoué sur les feedbacks du jeu de référence (onglet Qualité), dont on connaît la bonne réponse.">
        <TriageTest llmConfigured={isLlmConfigured()} />
      </Section>
      </DevOnly>

      <DevOnly>
      <PromptPreview
        prompt={triageSystemPrompt(instructionsBlock(ruleSet.instructions))}
        version={ruleSet.version}
        extra="À chaque appel s'ajoutent le catalogue des modules et fonctionnalités, puis jusqu'à 20 feedbacks. Chaque feedback trié garde la version des règles utilisée."
      />
      </DevOnly>
    </div>
  );
}
