import EmptyState from "@/app/components/EmptyState";

/* Qualité → User stories → Corrections: what the PO rewrites in the agent's stories (next step). */
export default function StoriesCorrectionsPage() {
  return (
    <EmptyState
      icon="quality"
      title="Pas encore de corrections suivies"
      description="Bientôt : chaque fois que le PO modifie une story écrite par l'agent, la version de l'agent et la sienne seront gardées. On verra ici ce qu'il réécrit le plus."
    />
  );
}
