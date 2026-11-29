import { connection } from "next/server";
import { Suspense } from "react";
import { DevOnly } from "@/app/components/dev-mode";
import { reviewSystemPrompt, storiesSystemPrompt } from "@/app/user-stories/_lib/story-llm";
import { resolveStoryModel } from "@/lib/llm";
import PromptPreview from "../_components/PromptPreview";
import Section from "../_components/Section";
import StoryFormatEditor from "../_components/StoryFormatEditor";
import { getStoryFormat } from "../_lib/store";

export default function AgentUserStoriesPage() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-zinc-200 dark:bg-zinc-800" aria-busy="true" />}>
      <StoryFormatData />
    </Suspense>
  );
}

async function StoryFormatData() {
  await connection();
  const format = await getStoryFormat();
  return (
    <div className="flex flex-col gap-6">
      <Section
        title="Format des user stories"
        badge={resolveStoryModel()?.label ?? "sans LLM"}
        description="Quand une évolution est acceptée, l'agent lit les demandes des clients, la stratégie et vos personas, puis rédige la story au format de l'équipe. Vous la modifiez ensuite dans l'onglet User stories."
      >
        <StoryFormatEditor initial={format} />
      </Section>

      <DevOnly>
        <PromptPreview
          title="Prompt de rédaction"
          prompt={storiesSystemPrompt(format)}
          version="appel 1"
          extra={`S'y ajoutent l'évolution, jusqu'à 15 messages clients (avec le domaine de l'entreprise, jamais l'adresse email), la stratégie, les personas et ${format.examples.length} stories exemplaires.`}
        />
        {format.review && (
          <PromptPreview
            title="Prompt de relecture"
            prompt={reviewSystemPrompt(format)}
            version="appel 2"
            extra="S'y ajoutent les mêmes éléments que pour la rédaction, et le brouillon à relire."
          />
        )}
      </DevOnly>
    </div>
  );
}
