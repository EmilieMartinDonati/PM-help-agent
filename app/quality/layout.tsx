import QualityTabs, { AGENT_TABS } from "./_components/shared/QualityTabs";
import PageTitle from "@/app/components/PageTitle";

export default function QualityLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-1 flex-col bg-zinc-50 dark:bg-black">
      <div className="border-b border-zinc-200 bg-white px-6 pt-4 dark:border-zinc-800 dark:bg-zinc-950">
        <PageTitle icon="quality" tone="amber">
          Qualité des agents
        </PageTitle>
        <QualityTabs tabs={AGENT_TABS} label="Agents" />
      </div>
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-6 py-6">{children}</div>
    </div>
  );
}
