import ConfigSubNav from "./_components/ConfigSubNav";

export default function ConfigurationLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col">
      <ConfigSubNav />
      {children}
    </div>
  );
}
