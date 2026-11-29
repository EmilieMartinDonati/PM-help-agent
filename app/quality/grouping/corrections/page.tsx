import CorrectionsData from "../../_components/analysis/CorrectionsData";

export default function CorrectionsPage({ searchParams }: { searchParams: Promise<{ demo?: string }> }) {
  return <CorrectionsData focus="grouping" searchParams={searchParams} />;
}
