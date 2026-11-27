import SubNav from "./_components/SubNav";

export default function AgentLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col bg-zinc-50 dark:bg-black">
      <div className="border-b border-zinc-200 bg-white px-6 pt-4 dark:border-zinc-800 dark:bg-zinc-950">
        <h1 className="text-xl font-semibold">Règles de l&apos;agent</h1>
        <p className="mt-0.5 text-sm text-zinc-500">
          Ce que l&apos;équipe produit et le service client apprennent à l&apos;agent. Les règles s&apos;appliquent aux prochains feedbacks et aux prochaines analyses.
        </p>
        <SubNav />
      </div>
      <div className="mx-auto w-full max-w-5xl px-6 py-6">{children}</div>
    </div>
  );
}
