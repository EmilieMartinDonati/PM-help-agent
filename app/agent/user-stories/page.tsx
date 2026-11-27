import { DevOnly } from "@/app/components/dev-mode";
import { storiesSystemPrompt } from "@/app/user-stories/_lib/story-llm";
import { resolveStoryModel } from "@/lib/llm";
import PromptPreview from "../_components/PromptPreview";
import Section from "../_components/Section";

const EXAMPLE = `En tant que Cheffe de projet, je veux pouvoir ne plus recréer chaque semaine les mêmes tâches, afin de ne rien oublier dans mes rituels d'équipe.

À cet effet : des tâches récurrentes (quotidienne, hebdomadaire, mensuelle).

Critères d'acceptation :
- Étant donné une tâche hebdomadaire cochée, quand la semaine suivante commence, alors une nouvelle tâche identique est créée.
- Étant donné une tâche récurrente, quand je modifie la récurrence, alors seules les prochaines occurrences changent.

Complexité : M (2 semaines)`;

export default function AgentUserStoriesPage() {
  return (
    <div className="flex flex-col gap-6">
      <Section
        title="Rédaction des user stories"
        badge={resolveStoryModel()?.label ?? "sans LLM"}
        description="Quand une évolution est acceptée, l'agent lit les demandes des clients, la stratégie et vos personas, puis rédige la story. Vous la modifiez directement dans l'onglet User stories."
      >
        <p className="whitespace-pre-wrap rounded-xl bg-zinc-50 p-4 text-sm leading-relaxed dark:bg-zinc-900">{EXAMPLE}</p>
      </Section>

      <DevOnly>
        <PromptPreview
          title="Prompt de rédaction"
          prompt={storiesSystemPrompt()}
          version="un appel par évolution"
          extra="S'y ajoutent l'évolution, jusqu'à 15 messages clients (avec le domaine de l'entreprise, jamais l'adresse email), la stratégie et les personas."
        />
      </DevOnly>
    </div>
  );
}
