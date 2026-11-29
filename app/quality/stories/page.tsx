import EmptyState from "@/app/components/EmptyState";

/* Qualité → User stories → Jeu de références: the pairs validated by the PO (next step). */
export default function StoriesReferencePage() {
  return (
    <EmptyState
      icon="quality"
      title="Pas encore de stories de référence"
      description="Bientôt : quand le PO valide une user story, il pourra l'ajouter ici avec son évolution et les demandes des clients. Ces paires serviront d'exemples à l'agent qui rédige les stories."
    />
  );
}
