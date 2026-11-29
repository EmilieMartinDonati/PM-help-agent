import QualityTabs from "../_components/shared/QualityTabs";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <QualityTabs
        size="sub"
        label="Qualité du RICE"
        tabs={[
          { href: "/quality/rice", label: "Jeu de références", exact: true },
          { href: "/quality/rice/evaluations", label: "Évaluations" },
          { href: "/quality/rice/corrections", label: "Corrections" },
        ]}
      />
      {children}
    </>
  );
}
