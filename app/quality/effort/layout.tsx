import QualityTabs from "../_components/shared/QualityTabs";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <QualityTabs
        size="sub"
        label="Qualité de l'effort"
        tabs={[
          { href: "/quality/effort", label: "Jeu de références", exact: true },
          { href: "/quality/effort/evaluations", label: "Évaluations" },
          { href: "/quality/effort/corrections", label: "Corrections" },
        ]}
      />
      {children}
    </>
  );
}
