import QualityTabs from "../_components/shared/QualityTabs";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <QualityTabs
        size="sub"
        label="Qualité du regroupement"
        tabs={[
          { href: "/quality/grouping", label: "Jeu de références", exact: true },
          { href: "/quality/grouping/evaluations", label: "Évaluations" },
          { href: "/quality/grouping/corrections", label: "Corrections" },
        ]}
      />
      {children}
    </>
  );
}
