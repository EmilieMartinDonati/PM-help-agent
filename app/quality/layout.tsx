import QualitySubNav from "./_components/QualitySubNav";

export default function QualityLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col bg-zinc-50 dark:bg-black">
      <div className="border-b border-zinc-200 bg-white px-6 pt-4 dark:border-zinc-800 dark:bg-zinc-950">
        <h1 className="text-xl font-semibold">Qualité des agents</h1>
        <p className="mt-0.5 text-sm text-zinc-500">Les réponses des agents comparées à un jeu de référence annoté à la main, et ce que le PO corrige en production.</p>
        <QualitySubNav />
      </div>
      <div className="mx-auto w-full max-w-6xl px-6 py-6">{children}</div>
    </div>
  );
}
