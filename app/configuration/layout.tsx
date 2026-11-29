import PageTitle from "@/app/components/PageTitle";
import ConfigSubNav from "./_components/ConfigSubNav";

export default function ConfigurationLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col">
      <div className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <div className="px-6 pt-4">
          <PageTitle icon="app" tone="indigo">
            Mon App
          </PageTitle>
        </div>
        <ConfigSubNav />
      </div>
      {children}
    </div>
  );
}
