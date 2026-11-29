import QualityTabs from "../_components/shared/QualityTabs";

export default function StoriesQualityLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <QualityTabs
        size="sub"
        label="Qualité des user stories"
        tabs={[
          { href: "/quality/stories", label: "Jeu de références", exact: true },
          { href: "/quality/stories/corrections", label: "Corrections" },
        ]}
      />
      {children}
    </>
  );
}
