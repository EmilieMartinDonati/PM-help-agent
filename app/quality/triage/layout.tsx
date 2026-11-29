import QualityTabs from "../_components/shared/QualityTabs";

export default function TriageQualityLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <QualityTabs
        size="sub"
        label="Qualité du tri"
        tabs={[
          { href: "/quality/triage", label: "Jeu de références", exact: true },
          { href: "/quality/triage/evaluations", label: "Évaluations" },
        ]}
      />
      {children}
    </>
  );
}
