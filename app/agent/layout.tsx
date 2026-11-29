import SubNav from "./_components/SubNav";
import PageTitle from "@/app/components/PageTitle";

export default function AgentLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col bg-zinc-50 dark:bg-black">
      <div className="border-b border-zinc-200 bg-white px-6 pt-4 dark:border-zinc-800 dark:bg-zinc-950">
        <PageTitle icon="settings" tone="violet">
          Paramétrage des analyses
        </PageTitle>
        <SubNav />
      </div>
      <div className="mx-auto w-full max-w-5xl px-6 py-6">{children}</div>
    </div>
  );
}
