import TriageTest from "@/app/agent/_components/TriageTest";
import { isLlmConfigured } from "@/lib/llm";

/*
 * Qualité → Tri → Évaluations. For now the test of Paramétrage → Tri (one
 * run, not kept); versioned like the analysis at the next step.
 */
export default function TriageEvaluationsPage() {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
      <div>
        <h2 className="font-semibold">Évaluer le tri</h2>
        <p className="text-sm text-zinc-500">
          Le tri est rejoué sur les feedbacks du jeu de références et comparé à
          leurs annotations : bug ou non, demande ou non, critique ou non, bon
          module. Les résultats ne sont pas encore gardés version par version
          comme pour l&apos;analyse.
        </p>
      </div>
      <TriageTest llmConfigured={isLlmConfigured()} />
    </section>
  );
}
